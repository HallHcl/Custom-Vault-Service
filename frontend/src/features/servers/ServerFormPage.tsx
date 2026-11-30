import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OptionalLabel } from "@/components/ui/optional-label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EnvironmentPicker } from "@/components/EnvironmentPicker";
import { ProjectPicker } from "@/components/ProjectPicker";
import { ConflictState } from "@/components/state/ConflictState";
import { ErrorState } from "@/components/state/ErrorState";
import { LoadingState } from "@/components/state/LoadingState";
import { HOME_SEGMENT, useBreadcrumbs } from "@/components/layout/BreadcrumbsContext";
import { ApiError, apiErrorMessage } from "@/api/errors";
import { toast } from "@/hooks/use-toast";
import { useConflictResolution } from "@/hooks/useConflictResolution";
import { useCreateServer, useServer, useUpdateServer } from "@/hooks/useServers";
import { cn } from "@/lib/utils";
import { panelSurface } from "@/lib/panelSurface";
import { ServiceTypeCombobox } from "@/components/ServiceTypeCombobox";

const ACCESS_METHODS = ["ssh", "rdp", "telnet", "web", "other"] as const;

const ACCESS_METHOD_LABELS: Record<(typeof ACCESS_METHODS)[number], string> = {
  ssh: "SSH",
  rdp: "RDP",
  telnet: "Telnet",
  web: "Web",
  other: "Other",
};

interface ServerInput {
  display_name: string;
  hostname: string;
  ip_address?: string;
  service_type?: string;
  access_method?: (typeof ACCESS_METHODS)[number];
  access_host?: string;
  access_port?: number;
  access_path?: string;
  tech_stack?: string[];
  monitoring_url?: string;
  username?: string;
  password?: string;
  cpu?: string | null;
  memory?: string | null;
  disk?: string | null;
  os?: string | null;
  notes?: string;
}

interface FieldErrors {
  display_name?: string;
  project_id?: string;
  environment_id?: string;
  hostname?: string;
  ip_address?: string;
  service_type?: string;
  access_method?: string;
  access_host?: string;
  access_port?: string;
  access_path?: string;
  tech_stack?: string;
  monitoring_url?: string;
  username?: string;
  password?: string;
  cpu?: string;
  memory?: string;
  disk?: string;
  os?: string;
  notes?: string;
}

interface ValidationDetails {
  fieldErrors?: Record<string, string[]>;
}

const EDITABLE_FIELDS = [
  "display_name",
  "environment_id",
  "hostname",
  "ip_address",
  "service_type",
  "access_method",
  "access_host",
  "access_port",
  "access_path",
  "tech_stack",
  "monitoring_url",
  "username",
  "password",
  "cpu",
  "memory",
  "disk",
  "os",
  "notes",
] as const;

const FIELD_DOM_ORDER: ReadonlyArray<{ key: keyof FieldErrors; elementId: string }> = [
  { key: "display_name", elementId: "display_name" },
  { key: "project_id", elementId: "project" },
  { key: "environment_id", elementId: "environment" },
  { key: "hostname", elementId: "hostname" },
  { key: "ip_address", elementId: "ip_address" },
  { key: "tech_stack", elementId: "tech_stack" },
  { key: "service_type", elementId: "service_type" },
  { key: "access_method", elementId: "access_method" },
  { key: "access_host", elementId: "access_host" },
  { key: "access_port", elementId: "access_port" },
  { key: "access_path", elementId: "access_path" },
  { key: "monitoring_url", elementId: "monitoring_url" },
  { key: "username", elementId: "username" },
  { key: "password", elementId: "password" },
  { key: "cpu", elementId: "cpu" },
  { key: "memory", elementId: "memory" },
  { key: "disk", elementId: "disk" },
  { key: "os", elementId: "os" },
  { key: "notes", elementId: "notes" },
];

function errorId(elementId: string) {
  return `${elementId}-error`;
}

const INVALID_CONTROL = "shadow-underline-danger focus-visible:shadow-underline-danger";

export interface ServerFormPageProps {
  mode?: "create" | "edit";
}

export default function ServerFormPage({ mode: modeProp }: ServerFormPageProps) {
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();

  const mode = modeProp ?? (params.id ? "edit" : "create");
  const isEdit = mode === "edit";
  const serverId = params.id;

  const {
    data: server,
    isLoading: isServerLoading,
    isError: isServerError,
    error: serverError,
    refetch: refetchServer,
  } = useServer(isEdit ? serverId : undefined);

  const createServer = useCreateServer();
  const updateServer = useUpdateServer();
  const { conflict: conflictInfo, isConflict, captureConflict, clearConflict } = useConflictResolution();

  useBreadcrumbs(
    isEdit
      ? server
        ? [
            HOME_SEGMENT,
            { label: "Servers", href: "/servers" },
            { label: server.display_name, href: `/servers/${server.id}` },
            { label: "Edit" },
          ]
        : [
            HOME_SEGMENT,
            { label: "Servers", href: "/servers" },
            { label: "Edit" },
          ]
      : [
          HOME_SEGMENT,
          { label: "Servers", href: "/servers" },
          { label: "New server" },
        ]
  );

  const [displayName, setDisplayName] = useState(server?.display_name ?? "");
  // Create-mode only: pick the Project first, then the Environment scoped to
  // it — environment names are just DEV/UAT/PROD, so an unscoped list can't be
  // told apart. Not sent to the API (the server is linked by environment_id).
  const [projectId, setProjectId] = useState<string | undefined>(undefined);
  const [environmentId, setEnvironmentId] = useState<string | undefined>(server?.environment?.id);
  const [hostname, setHostname] = useState(server?.hostname ?? "");
  const [ipAddress, setIpAddress] = useState(server?.ip_address ?? "");
  const [serviceType, setServiceType] = useState<string | undefined>(
    server?.service_type ?? undefined
  );
  const [accessMethod, setAccessMethod] = useState<(typeof ACCESS_METHODS)[number] | undefined>(
    server?.access_method ?? undefined
  );
  const [accessHost, setAccessHost] = useState(server?.access_host ?? "");
  const [accessPort, setAccessPort] = useState(server?.access_port != null ? String(server.access_port) : "");
  const [accessPath, setAccessPath] = useState(server?.access_path ?? "");
  const [techStack, setTechStack] = useState((server?.tech_stack ?? []).join(", "));
  const [monitoringUrl, setMonitoringUrl] = useState(server?.monitoring_url ?? "");
  const [username, setUsername] = useState(server?.username ?? "");
  const [password, setPassword] = useState(server?.password ?? "");
  const [cpu, setCpu] = useState(server?.cpu ?? "");
  const [memory, setMemory] = useState(server?.memory ?? "");
  const [disk, setDisk] = useState(server?.disk ?? "");
  const [os, setOs] = useState(server?.os ?? "");
  const [notes, setNotes] = useState(server?.notes ?? "");
  const [updatedAt, setUpdatedAt] = useState<string | undefined>(server?.updated_at);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);

  const formRef = useRef<HTMLFormElement>(null);

  // Pre-fill form state when editing and server is loaded or re-fetched
  useEffect(() => {
    if (!isEdit || !server) return;
    setDisplayName(server.display_name);
    setEnvironmentId(server.environment.id);
    setHostname(server.hostname);
    setIpAddress(server.ip_address ?? "");
    if (server.service_type) setServiceType(server.service_type);
    if (server.access_method) setAccessMethod(server.access_method);
    setAccessHost(server.access_host);
    setAccessPort(server.access_port != null ? String(server.access_port) : "");
    setAccessPath(server.access_path ?? "");
    setTechStack((server.tech_stack ?? []).join(", "));
    setMonitoringUrl(server.monitoring_url ?? "");
    setUsername(server.username ?? "");
    setPassword(server.password ?? "");
    setCpu(server.cpu ?? "");
    setMemory(server.memory ?? "");
    setDisk(server.disk ?? "");
    setOs(server.os ?? "");
    setNotes(server.notes ?? "");
    setUpdatedAt(server.updated_at);
  }, [isEdit, server]);

  function focusFirstInvalid(errors: FieldErrors) {
    const first = FIELD_DOM_ORDER.find(({ key }) => errors[key]);
    if (!first) return;
    document.getElementById(first.elementId)?.focus();
  }

  function buildInput(): ServerInput {
    const trimmedHost = hostname.trim();
    // The simplified "New server" form allows choosing service type and
    // connection type optionally (defaulting to none/unselected).
    return {
      display_name: isEdit ? displayName.trim() : trimmedHost,
      hostname: trimmedHost,
      ip_address: ipAddress.trim() || undefined,
      service_type: serviceType,
      access_method: accessMethod,
      // Create: omit — the backend derives `username@host`. Edit: send the
      // field the form exposes, falling back to derived `username@host` if empty.
      access_host: isEdit
        ? (accessHost.trim() ||
            (username.trim()
              ? `${username.trim()}@${ipAddress.trim() || trimmedHost}`
              : ipAddress.trim() || trimmedHost || undefined))
        : undefined,
      access_port: accessPort.trim() ? Number(accessPort) : undefined,
      access_path: accessPath.trim() || undefined,
      tech_stack: techStack
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      monitoring_url: monitoringUrl.trim() || undefined,
      username: username.trim() || undefined,
      password: password.trim() || undefined,
      cpu: isEdit ? (cpu.trim() || null) : (cpu.trim() || undefined),
      memory: isEdit ? (memory.trim() || null) : (memory.trim() || undefined),
      disk: isEdit ? (disk.trim() || null) : (disk.trim() || undefined),
      os: isEdit ? (os.trim() || null) : (os.trim() || undefined),
      notes: notes.trim() || undefined,
    };
  }

  function applyServerError(err: unknown): void {
    const title = isEdit ? "Couldn't update server" : "Couldn't create server";

    if (!(err instanceof ApiError)) {
      setFormError("Something went wrong. Please try again.");
      toast({ title, description: apiErrorMessage(err), variant: "destructive" });
      return;
    }

    if (isEdit && err.status === 409) {
      captureConflict(err);
      return;
    }

    if (err.status === 400 && err.code === "VALIDATION_ERROR") {
      const details = err.details as ValidationDetails | undefined;
      const nextErrors: FieldErrors = {};
      for (const [field, messages] of Object.entries(details?.fieldErrors ?? {})) {
        if (messages?.length && (EDITABLE_FIELDS as readonly string[]).includes(field)) {
          nextErrors[field as keyof FieldErrors] = messages[0];
        }
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        focusFirstInvalid(nextErrors);
        toast({ title, description: "Check the highlighted fields below.", variant: "destructive" });
        return;
      }
    }

    setFormError(err.message);
    toast({ title, description: err.message, variant: "destructive" });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(undefined);

    const input = buildInput();
    const nextErrors: FieldErrors = {};

    if (isEdit && !input.display_name) {
      nextErrors.display_name = "Display name is required.";
    }
    if (!isEdit && !projectId) {
      nextErrors.project_id = "Project is required.";
    }
    if (!isEdit && !environmentId) {
      nextErrors.environment_id = "Environment is required.";
    }
    if (!input.hostname) {
      nextErrors.hostname = "Hostname is required.";
    }
    if (monitoringUrl.trim()) {
      try {
        new URL(monitoringUrl.trim());
      } catch {
        nextErrors.monitoring_url = "Enter a valid URL.";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      focusFirstInvalid(nextErrors);
      return;
    }

    if (!isEdit && !environmentId) return;

    if (isEdit) {
      if (!serverId || !updatedAt) return;
      try {
        await updateServer.mutateAsync({
          id: serverId,
          data: { ...input, updated_at: updatedAt },
        });
        toast({ title: "Server updated" });
        navigate(`/servers/${serverId}`);
      } catch (err) {
        applyServerError(err);
      }
    } else {
      try {
        await createServer.mutateAsync({
          ...input,
          cpu: input.cpu ?? undefined,
          memory: input.memory ?? undefined,
          disk: input.disk ?? undefined,
          os: input.os ?? undefined,
          environment_id: environmentId!,
        });
        toast({ title: "Server created" });
        navigate("/servers");
      } catch (err) {
        applyServerError(err);
      }
    }
  }

  async function handleReloadLatest() {
    const result = await refetchServer();
    if (result.data) {
      setDisplayName(result.data.display_name);
      setHostname(result.data.hostname);
      setIpAddress(result.data.ip_address ?? "");
      setServiceType(result.data.service_type ?? undefined);
      setAccessMethod(result.data.access_method ?? undefined);
      setAccessHost(result.data.access_host);
      setAccessPort(result.data.access_port != null ? String(result.data.access_port) : "");
      setAccessPath(result.data.access_path ?? "");
      setTechStack((result.data.tech_stack ?? []).join(", "));
      setMonitoringUrl(result.data.monitoring_url ?? "");
      setUsername(result.data.username ?? "");
      setPassword(result.data.password ?? "");
      setCpu(result.data.cpu ?? "");
      setMemory(result.data.memory ?? "");
      setDisk(result.data.disk ?? "");
      setOs(result.data.os ?? "");
      setNotes(result.data.notes ?? "");
      setUpdatedAt(result.data.updated_at);
    }
    clearConflict();
  }

  async function handleRetryWithLatest() {
    if (!serverId) return;
    const result = await refetchServer();
    if (!result.data) return;

    const freshUpdatedAt = result.data.updated_at;
    setUpdatedAt(freshUpdatedAt);
    clearConflict();

    try {
      await updateServer.mutateAsync({
        id: serverId,
        data: { ...buildInput(), updated_at: freshUpdatedAt },
      });
      toast({ title: "Server updated" });
      navigate(`/servers/${serverId}`);
    } catch (err) {
      applyServerError(err);
    }
  }

  function handleCancel() {
    if (isEdit && serverId) {
      navigate(`/servers/${serverId}`);
    } else {
      navigate("/servers");
    }
  }

  const isSubmitting = createServer.isPending || updateServer.isPending;

  if (isEdit && isServerLoading) {
    return <LoadingState message="Loading server..." />;
  }

  if (isEdit && (isServerError || !server)) {
    return (
      <ErrorState
        error={serverError}
        message="This server could not be found."
        onRetry={() => refetchServer()}
      />
    );
  }

  const backHref = isEdit && serverId ? `/servers/${serverId}` : "/servers";
  const backLabel = isEdit && server ? `Back to ${server.display_name}` : isEdit ? "Back to server" : "Back to servers";

  return (
    <div className="space-y-6">
      <Link
        to={backHref}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {backLabel}
      </Link>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h1>{isEdit ? "Edit server" : "New server"}</h1>
          </CardTitle>
          <CardDescription>
            {isEdit
              ? "Update server configuration, tech stack, or access details."
              : "Add a new server to an environment."}
          </CardDescription>
        </CardHeader>

        {isConflict && conflictInfo && (
          <div className="p-6 pt-0">
            <ConflictState
              message={conflictInfo.message}
              onReloadLatest={handleReloadLatest}
              onKeepEditing={handleRetryWithLatest}
            />
          </div>
        )}

        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <CardContent className="space-y-4">
            {formError && (
              <p role="alert" className="text-sm text-danger">
                {formError}
              </p>
            )}

            {isEdit && (
              <div className="space-y-1">
                <Label htmlFor="display_name">Display name</Label>
                <Input
                  id="display_name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  aria-invalid={!!fieldErrors.display_name}
                  aria-describedby={fieldErrors.display_name ? errorId("display_name") : undefined}
                  className={cn(fieldErrors.display_name && INVALID_CONTROL)}
                />
                {fieldErrors.display_name && (
                  <p id={errorId("display_name")} className="text-xs text-danger">
                    {fieldErrors.display_name}
                  </p>
                )}
              </div>
            )}

            {isEdit && server ? (
              <div className="space-y-1">
                <Label htmlFor="environment">Environment</Label>
                <Input
                  id="environment"
                  value={`${server.environment.project.name} / ${server.environment.name}`}
                  disabled
                />
                <p className="text-xs text-muted-foreground">
                  A server's environment can't be changed after creation.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="project">Project</Label>
                  <ProjectPicker
                    id="project"
                    value={projectId}
                    onChange={(v) => {
                      setProjectId(v);
                      setEnvironmentId(undefined);
                    }}
                    placeholder="Select a project"
                    aria-invalid={!!fieldErrors.project_id}
                    aria-describedby={fieldErrors.project_id ? errorId("project") : undefined}
                    className={cn(fieldErrors.project_id && INVALID_CONTROL)}
                  />
                  {fieldErrors.project_id && (
                    <p id={errorId("project")} className="text-xs text-danger">
                      {fieldErrors.project_id}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="environment">Environment</Label>
                  <EnvironmentPicker
                    id="environment"
                    value={environmentId}
                    onChange={setEnvironmentId}
                    projectId={projectId}
                    disabled={!projectId}
                    placeholder={projectId ? "Select an environment" : "Select a project first"}
                    aria-invalid={!!fieldErrors.environment_id}
                    aria-describedby={fieldErrors.environment_id ? errorId("environment") : undefined}
                    className={cn(fieldErrors.environment_id && INVALID_CONTROL)}
                  />
                  {fieldErrors.environment_id && (
                    <p id={errorId("environment")} className="text-xs text-danger">
                      {fieldErrors.environment_id}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="hostname">Hostname</Label>
                <Input
                  id="hostname"
                  value={hostname}
                  onChange={(e) => setHostname(e.target.value)}
                  required
                  aria-invalid={!!fieldErrors.hostname}
                  aria-describedby={fieldErrors.hostname ? errorId("hostname") : undefined}
                  className={cn(fieldErrors.hostname && INVALID_CONTROL)}
                />
                {fieldErrors.hostname && (
                  <p id={errorId("hostname")} className="text-xs text-danger">
                    {fieldErrors.hostname}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <OptionalLabel htmlFor="ip_address">IP address</OptionalLabel>
                <Input
                  id="ip_address"
                  value={ipAddress}
                  onChange={(e) => setIpAddress(e.target.value)}
                  aria-invalid={!!fieldErrors.ip_address}
                  aria-describedby={fieldErrors.ip_address ? errorId("ip_address") : undefined}
                  className={cn(fieldErrors.ip_address && INVALID_CONTROL)}
                />
                {fieldErrors.ip_address && (
                  <p id={errorId("ip_address")} className="text-xs text-danger">
                    {fieldErrors.ip_address}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <OptionalLabel htmlFor="username">Username</OptionalLabel>
                <Input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="off"
                  placeholder="e.g. root"
                  aria-invalid={!!fieldErrors.username}
                  aria-describedby={fieldErrors.username ? errorId("username") : undefined}
                  className={cn(fieldErrors.username && INVALID_CONTROL)}
                />
                {fieldErrors.username && (
                  <p id={errorId("username")} className="text-xs text-danger">
                    {fieldErrors.username}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <OptionalLabel htmlFor="password">Password</OptionalLabel>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  aria-invalid={!!fieldErrors.password}
                  aria-describedby={fieldErrors.password ? errorId("password") : undefined}
                  className={cn(fieldErrors.password && INVALID_CONTROL)}
                />
                {fieldErrors.password && (
                  <p id={errorId("password")} className="text-xs text-danger">
                    {fieldErrors.password}
                  </p>
                )}
              </div>
            </div>

            {!isEdit && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <OptionalLabel htmlFor="service_type">Service type</OptionalLabel>
                  <ServiceTypeCombobox
                    id="service_type"
                    value={serviceType}
                    onChange={setServiceType}
                    aria-invalid={!!fieldErrors.service_type}
                    aria-describedby={fieldErrors.service_type ? errorId("service_type") : undefined}
                    className={cn(fieldErrors.service_type && INVALID_CONTROL)}
                  />
                  {fieldErrors.service_type && (
                    <p id={errorId("service_type")} className="text-xs text-danger">
                      {fieldErrors.service_type}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <OptionalLabel htmlFor="access_method">Connection type</OptionalLabel>
                  <Select
                    value={accessMethod}
                    onValueChange={(v) => {
                      setAccessMethod(v === "none" ? undefined : (v as (typeof ACCESS_METHODS)[number]));
                    }}
                  >
                    <SelectTrigger
                      id="access_method"
                      aria-invalid={!!fieldErrors.access_method}
                      aria-describedby={fieldErrors.access_method ? errorId("access_method") : undefined}
                      className={cn(fieldErrors.access_method && INVALID_CONTROL)}
                    >
                      <SelectValue placeholder="Select..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {ACCESS_METHODS.map((m) => (
                        <SelectItem key={m} value={m}>
                          {ACCESS_METHOD_LABELS[m]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldErrors.access_method && (
                    <p id={errorId("access_method")} className="text-xs text-danger">
                      {fieldErrors.access_method}
                    </p>
                  )}
                </div>
              </div>
            )}

            <fieldset className={cn(panelSurface(), "space-y-4 p-3")}>
              <legend className="px-1 text-label text-muted-foreground">
                Specifications
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <OptionalLabel htmlFor="cpu">CPU</OptionalLabel>
                  <Input
                    id="cpu"
                    value={cpu}
                    onChange={(e) => setCpu(e.target.value)}
                    placeholder="e.g. 8 vCPU"
                    aria-invalid={!!fieldErrors.cpu}
                    aria-describedby={fieldErrors.cpu ? errorId("cpu") : undefined}
                    className={cn(fieldErrors.cpu && INVALID_CONTROL)}
                  />
                  {fieldErrors.cpu && (
                    <p id={errorId("cpu")} className="text-xs text-danger">
                      {fieldErrors.cpu}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <OptionalLabel htmlFor="memory">Memory</OptionalLabel>
                  <Input
                    id="memory"
                    value={memory}
                    onChange={(e) => setMemory(e.target.value)}
                    placeholder="e.g. 32 GB"
                    aria-invalid={!!fieldErrors.memory}
                    aria-describedby={fieldErrors.memory ? errorId("memory") : undefined}
                    className={cn(fieldErrors.memory && INVALID_CONTROL)}
                  />
                  {fieldErrors.memory && (
                    <p id={errorId("memory")} className="text-xs text-danger">
                      {fieldErrors.memory}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <OptionalLabel htmlFor="disk">Disk</OptionalLabel>
                  <Input
                    id="disk"
                    value={disk}
                    onChange={(e) => setDisk(e.target.value)}
                    placeholder="e.g. 200 GB (OS 100 GB, DATA 100 GB)"
                    aria-invalid={!!fieldErrors.disk}
                    aria-describedby={fieldErrors.disk ? errorId("disk") : undefined}
                    className={cn(fieldErrors.disk && INVALID_CONTROL)}
                  />
                  {fieldErrors.disk && (
                    <p id={errorId("disk")} className="text-xs text-danger">
                      {fieldErrors.disk}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <OptionalLabel htmlFor="os">OS</OptionalLabel>
                  <Input
                    id="os"
                    value={os}
                    onChange={(e) => setOs(e.target.value)}
                    placeholder="e.g. AlmaLinux 9.7"
                    aria-invalid={!!fieldErrors.os}
                    aria-describedby={fieldErrors.os ? errorId("os") : undefined}
                    className={cn(fieldErrors.os && INVALID_CONTROL)}
                  />
                  {fieldErrors.os && (
                    <p id={errorId("os")} className="text-xs text-danger">
                      {fieldErrors.os}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>

            {isEdit && (
            <>
            <div className="space-y-1">
              <Label htmlFor="tech_stack">Tech stack</Label>
              <Input
                id="tech_stack"
                value={techStack}
                onChange={(e) => setTechStack(e.target.value)}
                placeholder="e.g. node, postgres, nginx"
                aria-invalid={!!fieldErrors.tech_stack}
                aria-describedby={fieldErrors.tech_stack ? errorId("tech_stack") : undefined}
                className={cn(fieldErrors.tech_stack && INVALID_CONTROL)}
              />
              <p className="text-xs text-muted-foreground">Comma-separated.</p>
              {fieldErrors.tech_stack && (
                <p id={errorId("tech_stack")} className="text-xs text-danger">
                  {fieldErrors.tech_stack}
                </p>
              )}
            </div>

            <fieldset className={cn(panelSurface(), "space-y-4 p-3")}>
              <legend className="px-1 text-label text-muted-foreground">
                Access documentation
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <OptionalLabel htmlFor="service_type">Service type</OptionalLabel>
                  <ServiceTypeCombobox
                    id="service_type"
                    value={serviceType}
                    onChange={setServiceType}
                    aria-invalid={!!fieldErrors.service_type}
                    aria-describedby={fieldErrors.service_type ? errorId("service_type") : undefined}
                    className={cn(fieldErrors.service_type && INVALID_CONTROL)}
                  />
                  {fieldErrors.service_type && (
                    <p id={errorId("service_type")} className="text-xs text-danger">
                      {fieldErrors.service_type}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <OptionalLabel htmlFor="access_method">Access method</OptionalLabel>
                  <Select
                    value={accessMethod ?? "none"}
                    onValueChange={(v) => {
                      setAccessMethod(v === "none" ? undefined : (v as (typeof ACCESS_METHODS)[number]));
                    }}
                  >
                    <SelectTrigger
                      id="access_method"
                      aria-invalid={!!fieldErrors.access_method}
                      aria-describedby={fieldErrors.access_method ? errorId("access_method") : undefined}
                      className={cn(fieldErrors.access_method && INVALID_CONTROL)}
                    >
                      <SelectValue placeholder="Select..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {ACCESS_METHODS.map((m) => (
                        <SelectItem key={m} value={m}>
                          {ACCESS_METHOD_LABELS[m]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldErrors.access_method && (
                    <p id={errorId("access_method")} className="text-xs text-danger">
                      {fieldErrors.access_method}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>

            <div className="space-y-1">
              <OptionalLabel htmlFor="monitoring_url">Monitoring URL</OptionalLabel>
              <Input
                id="monitoring_url"
                value={monitoringUrl}
                onChange={(e) => setMonitoringUrl(e.target.value)}
                placeholder="e.g. a Grafana dashboard link"
                aria-invalid={!!fieldErrors.monitoring_url}
                aria-describedby={fieldErrors.monitoring_url ? errorId("monitoring_url") : undefined}
                className={cn(fieldErrors.monitoring_url && INVALID_CONTROL)}
              />
              <p className="text-xs text-muted-foreground">
                A separate monitoring dashboard link — distinct from this server's access details
                above.
              </p>
              {fieldErrors.monitoring_url && (
                <p id={errorId("monitoring_url")} className="text-xs text-danger">
                  {fieldErrors.monitoring_url}
                </p>
              )}
            </div>
            </>
            )}

            <div className="space-y-1">
              <OptionalLabel htmlFor="notes">Notes</OptionalLabel>
              <Textarea
                id="notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                aria-invalid={!!fieldErrors.notes}
                aria-describedby={fieldErrors.notes ? errorId("notes") : undefined}
                className={cn(fieldErrors.notes && INVALID_CONTROL)}
              />
              {fieldErrors.notes && (
                <p id={errorId("notes")} className="text-xs text-danger">
                  {fieldErrors.notes}
                </p>
              )}
            </div>
          </CardContent>

          <CardFooter className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={handleCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : "Save"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
