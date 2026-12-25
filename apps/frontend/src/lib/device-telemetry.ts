import { Capacitor } from '@capacitor/core';
import { Device } from '@capacitor/device';
import { UAParser } from 'ua-parser-js';
import { appStorage } from '@/lib/storage';
import { logger } from '@/logger';

export interface CollectedTerminalTelemetry {
  readonly hardwareId: string;
  readonly hardwarePlatform: 'ANDROID' | 'IOS' | 'WEB';
  readonly deviceModel: string | null;
}

const FALLBACK_HARDWARE_ID_KEY = 'fapp_terminal_hardware_id_v1';

async function resolvePersistentFallbackId(): Promise<string> {
  const existing = await appStorage.getItem(FALLBACK_HARDWARE_ID_KEY);
  if (existing && existing.trim().length > 0) {
    return existing.trim();
  }
  const generated = `web-${crypto.randomUUID()}`;
  await appStorage.setItem(FALLBACK_HARDWARE_ID_KEY, generated);
  return generated;
}

function buildWebBrowserModel(): string | null {
  if (typeof navigator === 'undefined') return null;
  const parser = new UAParser(navigator.userAgent);
  const result = parser.getResult();
  const browser = result.browser.name;
  const os = result.os.name;
  const device = result.device.model ?? result.device.vendor;
  const parts = [
    device,
    os,
    browser,
  ].filter((part): part is string => Boolean(part && part.trim().length > 0));
  return parts.length > 0 ? parts.join(' • ') : null;
}

// Platform Adapter collecting hardware identifier, OS platform, and device model across Web & Capacitor
export async function collectTerminalTelemetry(): Promise<CollectedTerminalTelemetry> {
  try {
    const [idResult, infoResult] = await Promise.all([
      Device.getId(),
      Device.getInfo(),
    ]);

    const fallbackId = await resolvePersistentFallbackId();
    const hardwareId = idResult.identifier?.trim() || fallbackId;

    const nativePlatform = Capacitor.getPlatform().toUpperCase();
    const hardwarePlatform: 'ANDROID' | 'IOS' | 'WEB' =
      nativePlatform === 'ANDROID' ? 'ANDROID' : nativePlatform === 'IOS' ? 'IOS' : 'WEB';

    const nativeModel = [
      infoResult.manufacturer,
      infoResult.model,
      infoResult.operatingSystem,
    ]
      .filter((v): v is string => Boolean(v && v.trim().length > 0 && v !== 'unknown'))
      .join(' ');

    const deviceModel =
      hardwarePlatform === 'WEB'
        ? (buildWebBrowserModel() ?? (nativeModel || null))
        : nativeModel || null;

    return {
      hardwareId,
      hardwarePlatform,
      deviceModel,
    };
  } catch (error) {
    logger.warning('Terminal telemetry fallback engaged: {msg}', {
      msg: error instanceof Error ? error.message : String(error),
    });
    return {
      hardwareId: await resolvePersistentFallbackId(),
      hardwarePlatform: 'WEB',
      deviceModel: buildWebBrowserModel(),
    };
  }
}
