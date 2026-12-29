// Fixed private Mini App navigation intents. These are not credentials; server ownership and role checks remain mandatory.
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const adminPath = new RegExp('^/admin\\?beauty_transfer=(' + uuid + ')$');
const adminStart = new RegExp('^m1-admin-(' + uuid + ')$');
export function masterTelegramStartForPath(path: string | undefined) {
  // Owner handoff requires current Google OAuth proof; preserve its browser URL.
  if (path === '/admin') return 'm1-admin';
  if (path === '/beauty/workspace') return 'm1-workspace';
  const admin = adminPath.exec(path || '');
  return admin ? 'm1-admin-' + admin[1] : null;
}
export function masterTelegramPathForStart(start: string | undefined, hasTelegramInitData: boolean) {
  if (!hasTelegramInitData) return null;
  if (start === 'm1-admin') return '/admin?section=masters';
  if (start === 'm1-workspace') return '/beauty/workspace';
  const admin = adminStart.exec(start || '');
  return admin ? '/admin?beauty_transfer=' + admin[1] : null;
}
export function buildMasterTelegramUrl(path: string | undefined, botUsername: string, appName = '') {
  const start = masterTelegramStartForPath(path), bot = botUsername.trim().replace(/^@/, ''), app = appName.trim().replace(/^\/+|\/+$/g, '');
  if (!start || !/^[a-zA-Z0-9_]+$/.test(bot) || (app && !/^[a-zA-Z0-9_]+$/.test(app))) return null;
  return 'https://t.me/' + bot + (app ? '/' + app : '') + '?startapp=' + start;
}
