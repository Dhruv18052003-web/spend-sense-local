import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAppServices, ServicesProvider } from "../app/services";
import ErrorBoundary from "./ErrorBoundary";
import StorageGate from "./StorageGate";

afterEach(() => vi.restoreAllMocks());

function gate(services = createAppServices({ dbName: `gate-${Math.random()}` })) {
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter>
        <StorageGate>
          <p>the app</p>
        </StorageGate>
      </MemoryRouter>
    </ServicesProvider>,
  );
}

describe("StorageGate", () => {
  it("shows the app once storage opens", async () => {
    gate();
    expect(await screen.findByText("the app")).toBeInTheDocument();
  });

  it("explains the problem, and does not show the app, when the browser refuses to store data", async () => {
    const services = createAppServices({ dbName: `gate-${Math.random()}` });
    vi.spyOn(services.db, "open").mockRejectedValue(new Error("blocked"));
    gate(services);
    expect(await screen.findByRole("alert")).toHaveTextContent("not letting the app save data");
    expect(screen.getByRole("alert")).toHaveTextContent("private or incognito");
    expect(screen.queryByText("the app")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  });
});

describe("ErrorBoundary", () => {
  function Boom(): never {
    throw new Error("kaboom");
  }

  it("shows a calm message instead of a blank page, and says the data is safe", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <MemoryRouter>
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("alert")).toHaveTextContent("safe on this device");
    expect(screen.queryByText(/kaboom/)).not.toBeInTheDocument(); // no technical text for the user
  });

  it("is invisible when nothing goes wrong", () => {
    render(
      <ErrorBoundary>
        <p>fine</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("fine")).toBeInTheDocument();
  });
});
