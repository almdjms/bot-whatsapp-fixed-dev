// @ts-nocheck
import fs from "fs";
import path from "path";
import { BASE_DIR } from "./constants.js";

const REGISTRY_FILE =
  path.join(BASE_DIR, "registry.json");

function readRegistry() {

  try {

    if (!fs.existsSync(REGISTRY_FILE)) {
      return {};
    }

    const data =
      JSON.parse(
        fs.readFileSync(
          REGISTRY_FILE,
          "utf8"
        )
      );

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      return {};
    }

    return data;

  } catch (e) {

    console.log(
      "ERROR LEYENDO REGISTRY:",
      e?.message || e
    );

    return {};
  }
}

function writeRegistry(data) {

  fs.writeFileSync(
    REGISTRY_FILE,
    JSON.stringify(data, null, 2) + "\n",
    "utf8"
  );
}

export function getRegistry() {
  return readRegistry();
}

export function saveRegistryEntry(
  phone,
  data = {}
) {

  const registry =
    readRegistry();

  const key =
    String(phone).replace(/\D/g, "");

  registry[key] = {
    ...(registry[key] || {}),
    ...data,
    folder:
      data.folder ||
      registry[key]?.folder ||
      `./subbot-system/sessions/sub_${key}`
  };

  writeRegistry(registry);

  return registry[key];
}

export function removeRegistryEntry(phone) {

  const registry =
    readRegistry();

  const key =
    String(phone).replace(/\D/g, "");

  if (registry[key]) {

    delete registry[key];

    writeRegistry(registry);
  }
}

export {
  REGISTRY_FILE
};
