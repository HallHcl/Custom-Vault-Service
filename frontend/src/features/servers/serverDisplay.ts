import { api } from "@/lib/api";

export const SERVICE_TYPE_LABELS: Record<string, string> = {
  application: "Application",
  database: "Database",
  proxy: "Proxy",
  monitoring: "Monitoring",
  repository: "Repository",
  metrics: "Metrics",
  jump_host: "Jump host",
  other: "Other",
};

export const ACCESS_METHOD_LABELS: Record<string, string> = {
  ssh: "SSH",
  rdp: "RDP",
  telnet: "Telnet",
  web: "Web",
  other: "Other",
};

export interface ServerAccessLike {
  hostname: string;
  ip_address: string | null;
  access_method: string | null;
  access_host: string;
  access_port: number | null;
  access_path: string | null;
  username?: string | null;
}

/** Records a non-blocking audit log entry for server copy/access actions. */
export async function recordServerAccess(serverId: string, actionType: string): Promise<void> {
  try {
    await api.post(`/servers/${serverId}/access-log`, { action_type: actionType });
  } catch {
    // Non-blocking: audit failure should not disrupt user flow
  }
}

/** Resolves the displayable connection target (e.g. `root@10.0.0.1:22/path`). */
export function accessTargetOf(server: ServerAccessLike): string | null {
  const host =
    server.access_host ||
    (server.username && (server.ip_address || server.hostname)
      ? `${server.username}@${server.ip_address || server.hostname}`
      : server.ip_address || server.hostname || "");

  if (!host) return null;

  return `${host}${server.access_port ? `:${server.access_port}` : ""}${
    server.access_path ?? ""
  }`;
}

/** Builds the clipboard payload and label for a server's access method. */
export function getAccessCopyValue(server: ServerAccessLike): {
  value: string;
  isCommand: boolean;
  label: string;
  actionType: string;
} {
  const target = accessTargetOf(server);
  if (!target) {
    return { value: "", isCommand: false, label: "access host", actionType: "copy_access_host" };
  }

  if (server.access_method === "ssh") {
    const resolvedHost = server.ip_address || server.hostname || "";
    const sshPortPart =
      server.access_port && server.access_port !== 22 ? `-p ${server.access_port} ` : "";
    const parsedUser =
      server.username || (server.access_host?.includes("@") ? server.access_host.split("@")[0] : "");
    const sshUserPart = parsedUser ? `${parsedUser}@` : "";
    const sshCmd = resolvedHost ? `ssh ${sshPortPart}${sshUserPart}${resolvedHost}` : `ssh ${target}`;
    return {
      value: sshCmd,
      isCommand: true,
      label: "SSH command",
      actionType: "copy_ssh_command",
    };
  }

  if (server.access_method === "rdp") {
    const resolvedHost = server.ip_address || server.hostname || "";
    const rdpPortPart =
      server.access_port && server.access_port !== 3389 ? `:${server.access_port}` : "";
    const rdpTarget = resolvedHost ? `${resolvedHost}${rdpPortPart}` : target;
    return {
      value: `mstsc /v:${rdpTarget}`,
      isCommand: true,
      label: "RDP command",
      actionType: "copy_rdp_command",
    };
  }

  return {
    value: target,
    isCommand: false,
    label: "access host",
    actionType: "copy_access_host",
  };
}
