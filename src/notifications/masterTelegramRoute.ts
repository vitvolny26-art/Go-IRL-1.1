import { master001CrmRequestIdPattern } from "../admin/master001CrmReviewContract.js";
// Fixed private Mini App navigation intents. These are not credentials; server ownership and role checks remain mandatory.
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const adminPath = new RegExp('^/admin\\?beauty_transfer=(' + uuid + ')$');
const adminStart = new RegExp('^m1-admin-(' + uuid + ')$');
const claimPath = new RegExp('^/beauty/claim\\?owner_request=(' + uuid + ')&via=telegram$');
const claimStart = new RegExp('^m1-claim-(' + uuid + ')$');
export function masterTelegramStartForPath(path: string | undefined) {
  // Only explicitly Telegram-bound handoffs route into the Mini App.
  const claim=claimPath.exec(path||'');
  if(claim)return 'm1-claim-'+claim[1];
  if (path === '/admin') return 'm1-admin';
  if (path === '/beauty/workspace') return 'm1-workspace';
  const crm = /^\/admin\?master_intake=(GOIRL-[A-F0-9-]+)$/.exec(path || '');
  if (crm && master001CrmRequestIdPattern.test(crm[1])) return 'm1-review-' + crm[1];
  const admin = adminPath.exec(path || '');
  return admin ? 'm1-admin-' + admin[1] : null;
}
export function masterTelegramPathForStart(start: string | undefined, hasTelegramInitData: boolean) {
  if (!hasTelegramInitData) return null;
  const claim=claimStart.exec(start||'');
  if(claim)return '/beauty/claim?owner_request='+claim[1]+'&via=telegram';
  if (start === 'm1-admin') return '/admin?section=masters';
  if (start?.startsWith('m1-review-') && master001CrmRequestIdPattern.test(start.slice(10))) return '/admin?master_intake=' + start.slice(10);
  if (start === 'm1-workspace') return '/beauty/workspace';
  const admin = adminStart.exec(start || '');
  return admin ? '/admin?beauty_transfer=' + admin[1] : null;
}
export function buildMasterTelegramUrl(path: string | undefined, botUsername: string, appName = '') {
  const start = masterTelegramStartForPath(path), bot = botUsername.trim().replace(/^@/, ''), app = appName.trim().replace(/^\/+|\/+$/g, '');
  if (!start || !/^[a-zA-Z0-9_]+$/.test(bot) || (app && !/^[a-zA-Z0-9_]+$/.test(app))) return null;
  return 'https://t.me/' + bot + (app ? '/' + app : '') + '?startapp=' + start;
}
