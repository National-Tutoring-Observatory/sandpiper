import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { UploadedFile } from "../../app/modules/api/api.types.js";
import { FileService } from "../../app/modules/files/file.js";
import { ProjectService } from "../../app/modules/projects/project.js";
import createSessionsFromFiles from "../../app/modules/sessions/services/createSessionsFromFiles.server.js";
import { getProjectFileStoragePath } from "../../app/modules/uploads/helpers/projectFileStorage.js";
import splitMultipleSessionsIntoFiles from "../../app/modules/uploads/services/splitMultipleSessionsIntoFiles.js";
import uploadFile from "../../app/modules/uploads/services/uploadFile.js";
import { UserService } from "../../app/modules/users/user.js";
import { getSeededTeams } from "./teamSeeder.js";
import { getSeededUsers } from "./userSeeder.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXTURES_DIR = path.resolve(__dirname, "../fixtures");

const SEED_PROJECTS = [
  {
    name: "Tutoring Transcripts Study 2024",
    files: [{ name: "test_upload.csv", type: "CSV" }],
  },
  {
    name: "Tutoring Transcripts JSONL Study",
    files: [{ name: "test_upload.jsonl", type: "JSONL" }],
  },
];

export async function seedProjects() {
  const teams = await getSeededTeams();
  const users = await getSeededUsers();

  if (teams.length === 0) {
    console.warn("  ⚠️  No seeded teams found. Please run team seeder first.");
    return;
  }

  if (users.length === 0) {
    console.warn("  ⚠️  No seeded users found. Please run user seeder first.");
    return;
  }

  const admin = users.find((u) => u.role === "SUPER_ADMIN");
  if (!admin) {
    console.warn("  ⚠️  No admin user found.");
    return;
  }

  for (let i = 0; i < SEED_PROJECTS.length; i++) {
    const projectData = SEED_PROJECTS[i];
    const team = teams[i % teams.length]; // Distribute projects across teams

    try {
      // Check if project already exists
      const existing = await ProjectService.find({
        match: { name: projectData.name },
      });

      if (existing.length > 0) {
        console.log(
          `  ⏭️  Project '${projectData.name}' already exists, skipping...`,
        );
        continue;
      }

      // Create project
      const project = await ProjectService.create({
        name: projectData.name,
        team: team._id,
        createdBy: admin._id,
        isUploadingFiles: false,
        isConvertingFiles: false,
        hasSetupProject: true,
        hasErrored: false,
      });

      console.log(
        `  ✓ Created project: ${projectData.name} (ID: ${project._id})`,
      );

      // Create sessions from uploaded files and queue processing jobs
      console.log(`    → Processing files into sessions...`);
      await processProjectFiles(project._id, projectData.files);

      console.log(
        `  ✅ Project '${projectData.name}' seeded with ${projectData.files.length} files\n`,
      );
    } catch (error) {
      console.error(`  ✗ Error creating project ${projectData.name}:`, error);
      throw error;
    }
  }
}

async function processProjectFiles(
  projectId: string,
  files: Array<{ name: string; type: string }>,
) {
  const fixtureFiles: Array<{ file: UploadedFile; type: string }> = [];
  for (const fileConfig of files) {
    const fixturePath = path.join(FIXTURES_DIR, fileConfig.name);
    if (fs.existsSync(fixturePath)) {
      const fileBuffer = fs.readFileSync(fixturePath);
      const mimeType =
        fileConfig.type === "JSONL" ? "application/jsonl" : "text/csv";
      fixtureFiles.push({
        file: {
          originalName: fileConfig.name,
          mimeType,
          size: fileBuffer.length,
          buffer: fileBuffer,
        },
        type: fileConfig.type as "CSV" | "JSONL",
      });
    }
  }

  if (fixtureFiles.length === 0) {
    console.warn(`      ⚠️  No fixture files found`);
    return;
  }

  // Get the admin user for createdBy field
  const admins = await UserService.find({ match: { role: "SUPER_ADMIN" } });
  const adminUserId = admins[0]?._id;
  if (!adminUserId) {
    console.warn(`      ⚠️  No admin user found`);
    return;
  }

  // Step 1: Split CSV/JSONL files by session_id
  const filesToSplit = fixtureFiles.map(({ file }) => file);
  const splitFiles = await splitMultipleSessionsIntoFiles({
    files: filesToSplit,
  });
  console.log(
    `      ✓ Split ${fixtureFiles.length} file(s) into ${splitFiles.length} session(s)`,
  );

  const attributesMapping = {
    session_id: "session_id",
    role: "role",
    content: "content",
    sequence_id: "sequence_id",
    leadRole: "Tutor",
  };

  // Step 2: Upload split files to storage
  const uploadedFileIds: string[] = [];

  for (const splitFile of splitFiles) {
    const fileResult = await FileService.create({
      name: splitFile.originalName,
      project: projectId,
      fileType: "application/json",
      createdBy: adminUserId,
    });

    const uploadPath = getProjectFileStoragePath(
      projectId,
      fileResult._id,
      splitFile.originalName,
    );
    await uploadFile({ file: splitFile, uploadPath });

    await FileService.updateById(fileResult._id, { hasUploaded: true });

    uploadedFileIds.push(fileResult._id);
  }
  console.log(`      ✓ Uploaded ${uploadedFileIds.length} file(s)`);

  // Step 3: Create sessions and queue processing
  await createSessionsFromFiles({
    projectId,
    shouldCreateSessionModels: true,
    attributesMapping,
  });

  console.log(`      ✓ Sessions created and processing jobs queued`);
}
