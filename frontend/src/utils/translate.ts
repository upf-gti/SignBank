import { i18n } from 'boot/i18n';

// Text for a value of unknown type: objects are not turned into "[object Object]".
export function toDisplayText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return value.toString();
  return value == null ? '' : (JSON.stringify(value) ?? '');
}

export default function translate (key: string, params?: Record<string, unknown>) {
    if (!key) return ''
    if (params) {
        return i18n.global.t(key, params)
    }
    return i18n.global.t(key)
  }