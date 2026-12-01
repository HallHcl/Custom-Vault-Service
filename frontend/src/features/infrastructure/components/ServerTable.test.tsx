import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import ServerTable from "./ServerTable";
import type { Server } from "@/types";

const BASE_SERVER: Server = {
  id: "s1",
  environment_id: "e1",
  hostname: "srv-01",
  ip_address: "10.0.0.1",
  tech_stack: ["node", "postgresql"],
  monitoring_url: "https://zabbix.internal/host/1",
  notes: "Primary app node",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  deleted_at: null,
  display_name: "Srv 01",
  service_type: "application",
  access_method: "ssh",
  access_host: "root@10.0.0.1",
  access_port: 22,
  access_path: null,
  os: "Ubuntu 22.04",
  cpu: "4 vCPU",
  memory: "16 GB",
  disk: "200 GB",
};

describe("ServerTable", () => {
  it("renders Server, Type, IP (without copy button), Notes, and Details without an Access column", () => {
    render(
      <MemoryRouter>
        <ServerTable servers={[BASE_SERVER]} />
      </MemoryRouter>
    );

    expect(screen.getByText("Server")).toBeInTheDocument();
    expect(screen.getByText("Type")).toBeInTheDocument();
    expect(screen.getByText("IP")).toBeInTheDocument();
    expect(screen.getByText("Notes")).toBeInTheDocument();
    expect(screen.getByText("Details")).toBeInTheDocument();
    expect(screen.queryByText("Access")).not.toBeInTheDocument();
    expect(screen.queryByText("Credentials")).not.toBeInTheDocument();

    expect(screen.getByText("Srv 01")).toBeInTheDocument();
    expect(screen.getByText("srv-01")).toBeInTheDocument();
    expect(screen.getByText("Application")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.1")).toBeInTheDocument();
    expect(screen.getByText("Primary app node")).toBeInTheDocument();

    // Copy IP button and access target are intentionally omitted on Infrastructure table
    expect(screen.queryByRole("button", { name: /copy/i })).not.toBeInTheDocument();
    expect(screen.queryByText("root@10.0.0.1:22")).not.toBeInTheDocument();
  });

  it("omits duplicate hostname subtext when hostname matches display_name", () => {
    render(
      <MemoryRouter>
        <ServerTable servers={[{ ...BASE_SERVER, hostname: "Srv 01" }]} />
      </MemoryRouter>
    );

    expect(screen.getAllByText("Srv 01")).toHaveLength(1);
  });

  it("renders dash when server has no ip_address, service_type, or notes", () => {
    const emptyServer: Server = {
      ...BASE_SERVER,
      ip_address: null,
      service_type: null,
      notes: null,
    };

    render(
      <MemoryRouter>
        <ServerTable servers={[emptyServer]} />
      </MemoryRouter>
    );

    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  });

  it("expands Show details to display specs (OS, CPU, Memory, Disk), tech stack, and monitoring link", () => {
    render(
      <MemoryRouter>
        <ServerTable servers={[BASE_SERVER]} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Show" }));

    expect(screen.getByText("Specifications")).toBeInTheDocument();
    expect(screen.getByText("Ubuntu 22.04")).toBeInTheDocument();
    expect(screen.getByText("4 vCPU")).toBeInTheDocument();
    expect(screen.getByText("16 GB")).toBeInTheDocument();
    expect(screen.getByText("200 GB")).toBeInTheDocument();

    expect(screen.getByText("Tech stack")).toBeInTheDocument();
    expect(screen.getByText("node")).toBeInTheDocument();
    expect(screen.getByText("postgresql")).toBeInTheDocument();

    const monitoringLink = screen.getByRole("link", { name: /monitoring dashboard/i });
    expect(monitoringLink).toHaveAttribute("href", "https://zabbix.internal/host/1");

    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(screen.queryByText("Ubuntu 22.04")).not.toBeInTheDocument();
  });

  it("shows empty details message when no specs, tech stack, or monitoring URL exist", () => {
    const minimalServer: Server = {
      ...BASE_SERVER,
      os: null,
      cpu: null,
      memory: null,
      disk: null,
      tech_stack: [],
      monitoring_url: null,
    };

    render(
      <MemoryRouter>
        <ServerTable servers={[minimalServer]} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByText("No additional details recorded.")).toBeInTheDocument();
  });
});
