export interface FeatureFlag {
  _id: string;
  name: string;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type FeatureFlagIdInput = {
  featureFlagId: string;
};

export type CreateFeatureFlagInput = {
  name: string;
};

export type AddFeatureFlagUsersInput = FeatureFlagIdInput & {
  userIds: string[];
};

export type RemoveFeatureFlagUserInput = FeatureFlagIdInput & {
  userId: string;
};

export type GetAvailableFeatureFlagUsersInput = FeatureFlagIdInput & {
  currentPage?: number;
  searchValue?: string;
  sort?: string;
};
