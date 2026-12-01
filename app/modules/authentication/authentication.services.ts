import dayjs from "dayjs";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import sessionStorage from "../../../sessionStorage";
import type { ControllerContext } from "../api/api.types";
import { authenticator } from "./authentication.server";
import type {
  CompleteOnboardingInput,
  StartLoginInput,
} from "./authentication.types";
import { VALID_ROLES, VALID_USE_CASES } from "./helpers/onboardingOptions";
import sanitizeReturnTo from "./helpers/sanitizeReturnTo";

function getSession({ req }: ControllerContext) {
  return sessionStorage.getSession(req.headers.cookie);
}

function getUser({ user }: ControllerContext) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }
  return user;
}

function isOnboarded(user: User) {
  return Boolean(user.onboardingComplete && user.termsAcceptedAt);
}

function invalidOnboarding(code: string, message: string) {
  return { statusCode: 400, code, message };
}

export async function getAuthenticatedUser(context: ControllerContext) {
  const { res, user } = context;
  if (!user) {
    return { data: null };
  }

  const session = await getSession(context);
  const lastActivity = session.get("lastActivity") as number | undefined;
  const expirationThreshold = dayjs().subtract(72, "hour");

  if (lastActivity && dayjs(lastActivity).isBefore(expirationThreshold)) {
    res.append("Set-Cookie", await sessionStorage.destroySession(session));
    return { data: null };
  }

  session.set("lastActivity", dayjs().valueOf());
  res.append("Set-Cookie", await sessionStorage.commitSession(session));
  return { data: user };
}

export async function startLogin(
  { provider, returnTo, inviteId }: StartLoginInput,
  context: ControllerContext,
) {
  const { req, res } = context;
  const session = await getSession(context);

  const sanitizedReturnTo = sanitizeReturnTo(returnTo);
  if (sanitizedReturnTo !== "/") {
    session.flash("returnTo", sanitizedReturnTo);
  }

  const referrerSplit = req.get("Referer")?.split("/") || [];
  if (
    inviteId &&
    referrerSplit[referrerSplit.length - 1] === inviteId &&
    referrerSplit[referrerSplit.length - 2] === "invite"
  ) {
    const invitedUsers = await UserService.find({
      match: { inviteId, isRegistered: false },
    });
    if (invitedUsers.length === 0) {
      throw { statusCode: 404, message: "Invalid invite" };
    }
    session.flash("inviteId", inviteId);
  }

  const request = new Request(
    `${req.protocol}://${req.get("host")}${req.originalUrl}`,
  );

  try {
    await authenticator.authenticate(provider, request);
  } catch (error) {
    const redirectTo =
      error instanceof Response ? error.headers.get("Location") : null;
    if (!redirectTo) throw error;

    for (const cookie of (error as Response).headers.getSetCookie()) {
      res.append("Set-Cookie", cookie);
    }
    res.append("Set-Cookie", await sessionStorage.commitSession(session));
    return { data: { redirectTo } };
  }

  throw { statusCode: 500, message: "Sign-in could not be started" };
}

export async function logout(context: ControllerContext) {
  const session = await getSession(context);
  context.res.append(
    "Set-Cookie",
    await sessionStorage.destroySession(session),
  );
  return { data: { loggedOut: true } };
}

export async function acceptTerms(context: ControllerContext) {
  const user = getUser(context);
  if (isOnboarded(user)) {
    return { data: { redirectTo: "/" } };
  }

  await UserService.updateById(user._id, { termsAcceptedAt: new Date() });
  return { data: { redirectTo: null } };
}

export async function completeOnboarding(
  {
    institution,
    userRole,
    useCases,
    scholarshipInterest,
  }: CompleteOnboardingInput,
  context: ControllerContext,
) {
  const user = getUser(context);
  if (isOnboarded(user)) {
    return { data: { redirectTo: "/" } };
  }

  if (!user.termsAcceptedAt) {
    throw invalidOnboarding("general", "You must accept the terms first");
  }
  if (!institution.trim()) {
    throw invalidOnboarding("institution", "Institution is required");
  }
  if (!(VALID_ROLES as readonly string[]).includes(userRole)) {
    throw invalidOnboarding("userRole", "Please select a valid role");
  }
  if (
    useCases.length === 0 ||
    !useCases.every((useCase) =>
      (VALID_USE_CASES as readonly string[]).includes(useCase),
    )
  ) {
    throw invalidOnboarding("useCases", "Please select at least one use case");
  }

  await UserService.updateById(user._id, {
    institution: institution.trim(),
    userRole,
    useCases,
    scholarshipInterest,
    onboardingComplete: true,
  });

  const session = await getSession(context);
  const redirectTo = sanitizeReturnTo(session.get("returnTo"));
  context.res.append("Set-Cookie", await sessionStorage.commitSession(session));

  return { data: { redirectTo } };
}
