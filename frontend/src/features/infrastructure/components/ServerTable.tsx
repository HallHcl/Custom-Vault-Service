import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SERVICE_TYPE_LABELS } from "@/features/servers/serverDisplay";
import type { Server } from "@/types";

interface Props {
  servers: Server[];
}

/** Read-only server list used on InfrastructurePage and EnvironmentDetailPage. */
export default function ServerTable({ servers }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Server</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>IP</TableHead>
            <TableHead>Notes</TableHead>
            <TableHead className="text-right">Details</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {servers.map((server) => {
            const techStack = Array.isArray(server.tech_stack) ? server.tech_stack : [];
            const hasSpecs = Boolean(server.os || server.cpu || server.memory || server.disk);
            const hasDetails = hasSpecs || techStack.length > 0 || Boolean(server.monitoring_url);
            const open = expandedId === server.id;

            return (
              <Fragment key={server.id}>
                <TableRow className={open ? "border-b-0" : undefined}>
                  <TableCell className="font-medium">
                    <Link to={`/servers/${server.id}`} className="hover:underline">
                      {server.display_name}
                    </Link>
                    {server.hostname !== server.display_name && (
                      <div className="text-xs font-normal text-muted-foreground">
                        {server.hostname}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {server.service_type ? (
                      <Badge variant="neutral">
                        {SERVICE_TYPE_LABELS[server.service_type] ?? server.service_type}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {server.ip_address ? (
                      <span className="font-mono text-sm tabular-nums">{server.ip_address}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[18rem] truncate text-sm text-muted-foreground">
                    {server.notes ?? "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setExpandedId(open ? null : server.id)}
                    >
                      {open ? "Hide" : "Show"}
                    </Button>
                  </TableCell>
                </TableRow>
                {open && (
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableCell colSpan={5} className="space-y-4 py-4">
                      {hasSpecs && (
                        <div>
                          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            Specifications
                          </p>
                          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                            <div>
                              <dt className="text-xs text-muted-foreground">OS</dt>
                              <dd className="font-medium">{server.os || "—"}</dd>
                            </div>
                            <div>
                              <dt className="text-xs text-muted-foreground">CPU</dt>
                              <dd className="font-mono">{server.cpu || "—"}</dd>
                            </div>
                            <div>
                              <dt className="text-xs text-muted-foreground">Memory</dt>
                              <dd className="font-mono">{server.memory || "—"}</dd>
                            </div>
                            <div>
                              <dt className="text-xs text-muted-foreground">Disk</dt>
                              <dd className="font-mono">{server.disk || "—"}</dd>
                            </div>
                          </dl>
                        </div>
                      )}

                      {techStack.length > 0 && (
                        <div>
                          <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            Tech stack
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {techStack.map((tech, index) => (
                              <Badge key={index} variant="secondary">
                                {String(tech)}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      {server.monitoring_url && (
                        <div>
                          <a
                            href={server.monitoring_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-sm text-brand underline underline-offset-2"
                          >
                            Monitoring dashboard
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}

                      {!hasDetails && (
                        <p className="text-xs text-muted-foreground">
                          No additional details recorded.
                        </p>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
