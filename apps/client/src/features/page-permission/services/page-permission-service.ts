import api from "@/lib/api-client";
import { IPagination } from "@/lib/types";
import {
  IAddPagePermission,
  IPagePermissionMember,
  IPageRestrictionInfo,
  IRemovePagePermission,
  IUpdatePagePermissionRole,
} from "../types/page-permission.types";

export async function restrictPage(pageId: string): Promise<void> {
  await api.post("/pages/restrict", { pageId });
}

export async function unrestrictPage(pageId: string): Promise<void> {
  await api.post("/pages/remove-restriction", { pageId });
}

export async function addPagePermission(
  data: IAddPagePermission,
): Promise<void> {
  await api.post("/pages/add-permission", data);
}

export async function removePagePermission(
  data: IRemovePagePermission,
): Promise<void> {
  await api.post("/pages/remove-permission", data);
}

export async function updatePagePermissionRole(
  data: IUpdatePagePermissionRole,
): Promise<void> {
  await api.post("/pages/update-permission", data);
}

export async function getPagePermissions(
  pageId: string,
  cursor?: string,
): Promise<IPagination<IPagePermissionMember>> {
  const res = await api.post<IPagination<IPagePermissionMember>>(
    "/pages/permissions",
    { pageId, ...(cursor && { cursor }) },
  );
  return res.data;
}

export async function getPageRestrictionInfo(
  pageId: string,
): Promise<IPageRestrictionInfo> {
  const res = await api.post<IPageRestrictionInfo>("/pages/permission-info", {
    pageId,
  });
  return res.data;
}
