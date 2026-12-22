// @ts-nocheck
import path from "path";
import fs from "fs";

export const MAX_SUBBOTS = 5;

export const BASE_DIR =
path.join(
  process.cwd(),
  "subbot-system"
);

export const SESSIONS_DIR =
path.join(
  BASE_DIR,
  "sessions"
);

if(!fs.existsSync(SESSIONS_DIR)){
  fs.mkdirSync(
    SESSIONS_DIR,
    {recursive:true}
  );
}
