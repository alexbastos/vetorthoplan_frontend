import { queryOptions, type QueryClient } from "@tanstack/react-query"

import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import { fetchImagePlan, ImagePlanError, isTemporaryPlanError } from "../services/image-plan-api"
import { isCalibrationSaveLocked, isPlanImageDeleted, type PlanIdentity } from "./calibration-save-state"

function imagePlanQueryOptions(client: QueryClient, identity: PlanIdentity, options: { fetchImpl?: typeof fetch; enabled?: boolean } = {}) {
  return queryOptions({
    queryKey: keys.imagePlan(identity.caseId, identity.imageId),
    queryFn: async ({ signal }) => {
      if (isPlanImageDeleted(client, identity)) throw new ImagePlanError("IMAGE_NOT_FOUND")
      const plan = await fetchImagePlan(identity.caseId, identity.imageId, { fetchImpl: options.fetchImpl, signal })
      if (isPlanImageDeleted(client, identity)) throw new ImagePlanError("IMAGE_NOT_FOUND")
      return plan
    },
    enabled: () => options.enabled !== false && Boolean(identity.caseId && identity.imageId)
      && !isPlanImageDeleted(client, identity) && !isCalibrationSaveLocked(client, identity.caseId, identity.imageId),
    // Three more attempts, as in the reference, before the radiograph is closed.
    retry: (attempts, error) => attempts < 3 && error instanceof ImagePlanError && isTemporaryPlanError(error.code),
    refetchOnWindowFocus: false, staleTime: 0, gcTime: Infinity,
  })
}

export { imagePlanQueryOptions }
