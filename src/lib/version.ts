import { REPOSITORY_URL } from "@/lib/limits";
import { version } from "../../package.json";

export const VERSION = version;

/** Where people who use this copy find its source, as the AGPL asks. */
export const sourceUrl = () => process.env.SOURCE_CODE_URL?.trim() || REPOSITORY_URL;
