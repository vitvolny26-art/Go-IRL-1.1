import { useState } from "react";
import {
  createMasters002ZohoAuthorizationUrl,
  disconnectMasters002Zoho,
  readMasters002ZohoConnection,
} from "./zohoConnection";

const authorizationEndpoint = "https://accounts.zoho.eu/oauth/v2/auth";
const redirectUri = `${window.location.origin}/masters/zoho/callback`;
const clientId = import.meta.env.VITE_ZOHO_PERSONAL_CLIENT_ID as string | undefined;

export function Masters002ZohoConnectionPanel() {
  const [connection, setConnection] = useState(() => readMasters002ZohoConnection());
  const connect = () => {
    if (!clientId) return;
    const state = crypto.randomUUID();
    sessionStorage.setItem("go-irl:masters002:zoho-oauth-state:v1", state);
    window.location.assign(createMasters002ZohoAuthorizationUrl({
      authorizationEndpoint,
      clientId,
      redirectUri,
      state,
      scope: "ZohoCRM.modules.READ,ZohoCRM.modules.CREATE,ZohoCRM.modules.UPDATE",
    }));
  };
  return <div className="masters002-zoho-connection" aria-labelledby="masters002-zoho-title">
    <h3 id="masters002-zoho-title">Личный Zoho CRM</h3>
    <p>Подключается только личный Zoho мастера. GO IRL не хранит клиентские карточки.</p>
    {connection.status === "connected" ? <>
      <p role="status">Zoho подключён{connection.organizationId ? ` · ${connection.organizationId}` : ""}.</p>
      {connection.contactsUrl && <a href={connection.contactsUrl} target="_blank" rel="noreferrer">Открыть клиентов в Zoho</a>}
      <button type="button" onClick={() => setConnection(disconnectMasters002Zoho())}>Отключить Zoho</button>
    </> : <button type="button" onClick={connect} disabled={!clientId}>Подключить личный Zoho одной кнопкой</button>}
  </div>;
}
