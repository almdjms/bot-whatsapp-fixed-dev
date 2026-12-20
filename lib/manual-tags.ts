// @ts-nocheck
/* ============================================================
 * MANUAL_TAGS_STUB — neutralizado
 * ------------------------------------------------------------
 * Este archivo fue reemplazado por un stub para evitar
 * la creación de la carpeta manual-tags/ (2 GB innecesarios).
 *
 * Todas las funciones devuelven valores vacíos o null.
 * No crea carpetas ni escribe archivos.
 * ============================================================ */

export function normalizeManualTag(tag = '') {
  return String(tag || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function createManualTag() {
  return { ok: false, reason: 'disabled' };
}

export function deleteManualTag() {
  return { ok: false, reason: 'disabled' };
}

export function getManualTag() {
  return null;
}

export function addManualTagImages() {
  return { ok: false, reason: 'disabled' };
}

export async function captureManualTagImage() {
  return { ok: false, reason: 'disabled' };
}

export function getManualTagPendingImages() {
  return [];
}

export function consumeManualTagImages() {
  return [];
}
