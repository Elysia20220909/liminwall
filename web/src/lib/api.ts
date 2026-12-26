// Real backend client barrel — composes domain API modules without changing public imports.
import { assetsApi } from "./api/assets";
import { defenseApi } from "./api/defense";
import { interceptApi } from "./api/intercept";
import { systemApi } from "./api/system";
import { tasksApi } from "./api/tasks";

export { HttpError, http, openSse } from "./api/client";

export const api = {
  ...tasksApi,
  ...assetsApi,
  ...systemApi,
  ...interceptApi,
  ...defenseApi,
};
