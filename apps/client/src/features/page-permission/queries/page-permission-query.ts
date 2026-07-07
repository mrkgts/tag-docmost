import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  UseQueryResult,
} from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { IPage } from "@/features/page/types/page.types";
import {
  IAddPagePermission,
  IPageRestrictionInfo,
  IRemovePagePermission,
  IUpdatePagePermissionRole,
} from "../types/page-permission.types";
import {
  addPagePermission,
  getPagePermissions,
  getPageRestrictionInfo,
  removePagePermission,
  restrictPage,
  unrestrictPage,
  updatePagePermissionRole,
} from "../services/page-permission-service";

const RESTRICTION_INFO_KEY = "page-restriction-info";
const PERMISSIONS_KEY = "page-permissions";

function errorMessageOf(error: unknown, fallback: string): string {
  return (error as any)?.["response"]?.data?.message || fallback;
}

export function usePageRestrictionInfoQuery(
  pageId: string | undefined,
): UseQueryResult<IPageRestrictionInfo, Error> {
  return useQuery({
    queryKey: [RESTRICTION_INFO_KEY, pageId],
    queryFn: () => getPageRestrictionInfo(pageId),
    enabled: !!pageId,
  });
}

export function usePagePermissionsQuery(pageId: string) {
  return useInfiniteQuery({
    queryKey: [PERMISSIONS_KEY, pageId],
    queryFn: ({ pageParam }) => getPagePermissions(pageId, pageParam),
    enabled: !!pageId,
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
  });
}

function syncRestrictionCache(
  queryClient: ReturnType<typeof useQueryClient>,
  pageId: string,
  hasRestriction: boolean,
) {
  queryClient.setQueriesData<IPage>({ queryKey: ["pages"] }, (old) =>
    old?.id === pageId
      ? { ...old, permissions: { ...old.permissions, hasRestriction } }
      : old,
  );
  queryClient.invalidateQueries({ queryKey: [RESTRICTION_INFO_KEY, pageId] });
  queryClient.removeQueries({ queryKey: [PERMISSIONS_KEY, pageId] });
}

export function useRestrictPageMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, string>({
    mutationFn: (pageId) => restrictPage(pageId),
    onSuccess: (_, pageId) => syncRestrictionCache(queryClient, pageId, true),
    onError: (error) =>
      notifications.show({
        message: errorMessageOf(error, t("Failed to restrict page")),
        color: "red",
      }),
  });
}

export function useUnrestrictPageMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, string>({
    mutationFn: (pageId) => unrestrictPage(pageId),
    onSuccess: (_, pageId) => syncRestrictionCache(queryClient, pageId, false),
    onError: (error) =>
      notifications.show({
        message: errorMessageOf(error, t("Failed to remove page restriction")),
        color: "red",
      }),
  });
}

export function useAddPagePermissionMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, IAddPagePermission>({
    mutationFn: (data) => addPagePermission(data),
    onSuccess: (_, variables) =>
      queryClient.invalidateQueries({
        queryKey: [PERMISSIONS_KEY, variables.pageId],
      }),
    onError: (error) =>
      notifications.show({
        message: errorMessageOf(error, t("Failed to add permission")),
        color: "red",
      }),
  });
}

export function useRemovePagePermissionMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, IRemovePagePermission>({
    mutationFn: (data) => removePagePermission(data),
    onSuccess: (_, variables) =>
      queryClient.invalidateQueries({
        queryKey: [PERMISSIONS_KEY, variables.pageId],
      }),
    onError: (error) =>
      notifications.show({
        message: errorMessageOf(error, t("Failed to remove permission")),
        color: "red",
      }),
  });
}

export function useUpdatePagePermissionRoleMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, IUpdatePagePermissionRole>({
    mutationFn: (data) => updatePagePermissionRole(data),
    onSuccess: (_, variables) =>
      queryClient.refetchQueries({
        queryKey: [PERMISSIONS_KEY, variables.pageId],
      }),
    onError: (error) =>
      notifications.show({
        message: errorMessageOf(error, t("Failed to update permission")),
        color: "red",
      }),
  });
}
