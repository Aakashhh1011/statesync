export function detectBrowser(): string {
  if (typeof navigator === 'undefined') return 'Unknown Browser';
  const ua = navigator.userAgent;
  if (ua.includes('Edg/')) return 'Microsoft Edge';
  if (ua.includes('Chrome/') && !ua.includes('Edg/')) return 'Google Chrome';
  if (ua.includes('Firefox/')) return 'Mozilla Firefox';
  if (ua.includes('Safari/') && !ua.includes('Chrome/')) return 'Apple Safari';
  return 'Web Browser';
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Workstation';
  const ua = navigator.userAgent;
  let os = 'Desktop';
  if (ua.includes('Mac OS X')) os = 'MacBook / macOS';
  else if (ua.includes('Windows')) os = 'Windows PC';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS / iPadOS';
  else if (ua.includes('Android')) os = 'Android Device';
  else if (ua.includes('Linux')) os = 'Linux Workstation';
  return `${os} · ${detectBrowser()}`;
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const DEVICE_ID_KEY = 'statesync_device_id';
const DEVICE_NAME_KEY = 'statesync_device_name';

export function getOrCreateLocalDeviceId(): string {
  if (typeof localStorage === 'undefined') return generateUuid();
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = generateUuid();
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function getOrCreateLocalDeviceName(): string {
  if (typeof localStorage === 'undefined') return 'Workstation';
  let name = localStorage.getItem(DEVICE_NAME_KEY);
  if (!name) {
    name = detectDeviceLabel();
    localStorage.setItem(DEVICE_NAME_KEY, name);
  }
  return name;
}

export function setLocalDeviceName(name: string): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(DEVICE_NAME_KEY, name);
  }
}
