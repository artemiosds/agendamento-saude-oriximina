import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AltaTratamentoDialog } from "./AltaTratamentoDialog";
const fixture = vi.hoisted(() => ({ register: vi.fn(), enqueue: vi.fn(), concluded: vi.fn(), onSuccess: vi.fn(), onOpenChange: vi.fn() }));
vi.mock("@/services/treatmentDischargeService", () => ({ registerTreatmentDischarge: fixture.register }));
vi.mock("@/services/treatmentAbandonmentQueue", () => ({ requeueAbandonedCycle: fixture.enqueue, requeueConcludedCycle: fixture.concluded }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({
  select: () => ({ eq: () => ({ gte: () => ({ in: async () => ({ count: 0, error: null }) }) }) }),
}) } }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => open ? <div>{children}</div> : null,
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Context = React.createContext<(value: string) => void>(() => {});
  return {
    Select: ({ children, onValueChange }: any) => <Context.Provider value={onValueChange}>{children}</Context.Provider>,
    SelectContent: ({ children }: any) => <div>{children}</div>,
    SelectItem: ({ children, value }: any) => { const change = React.useContext(Context); return <button onClick={() => change(value)}>{children}</button>; },
    SelectTrigger: ({ children }: any) => <div>{children}</div>, SelectValue: () => null,
  };
});
vi.mock("@/components/ui/radio-group", () => ({ RadioGroup: ({ children }: any) => <div>{children}</div>, RadioGroupItem: () => <input type="radio" readOnly /> }));
vi.mock("@/components/ui/checkbox", () => ({ Checkbox: ({ checked, onCheckedChange, disabled }: any) => <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onCheckedChange(e.target.checked)} /> }));
const cycle = { id: "c1", patient_id: "p1", professional_id: "pr1", unit_id: "u1", treatment_type: "Fisioterapia" };
beforeEach(() => {
  vi.clearAllMocks();
  fixture.register.mockResolvedValue({ discharge_id: "d1", removed_sessions: 2, removed_appointments: 2 });
  fixture.enqueue.mockResolvedValue(undefined);
});
afterEach(cleanup);
function mount() {
  render(<AltaTratamentoDialog open onOpenChange={fixture.onOpenChange} cycle={cycle} patientName="Paciente" onSuccess={fixture.onSuccess} />);
}
describe("alta e reencaminhamento", () => {
  it("conclusão mantém a rotina original e não encaminha à fila", async () => {
    mount();
    fireEvent.click(screen.getByText("Conclusão do tratamento"));
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "Conclusão clínica" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Alta" }));
    await waitFor(() => expect(fixture.onSuccess).toHaveBeenCalled());
    expect(fixture.register).toHaveBeenCalledWith(expect.objectContaining({ type: "conclusao" }));
    expect(fixture.enqueue).not.toHaveBeenCalled();
  });
  it("encaminha apenas quando a opção por abandono é marcada", async () => {
    mount(); fireEvent.click(screen.getByText("Outro motivo"));
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "Faltas" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Alta" }));
    await waitFor(() => expect(fixture.enqueue).toHaveBeenCalledWith(cycle));
    await waitFor(() => expect(fixture.onSuccess).toHaveBeenCalled());
    expect(fixture.register).toHaveBeenCalledTimes(1);
  });
  it("conclusão pode encaminhar sem dispensar a carência configurada", async () => {
    fixture.register.mockResolvedValue({ discharge_id: "d1", removed_sessions: 0, removed_appointments: 0, careness: { created: true, profession: "Fisioterapia", release_date: "2027-03-16" } });
    fixture.concluded.mockResolvedValue(undefined);
    mount(); fireEvent.click(screen.getByText("Conclusão do tratamento"));
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "Necessidade de novo ciclo" } });
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByText(/carência configurada continua válida/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Alta" }));
    await waitFor(() => expect(fixture.concluded).toHaveBeenCalledWith(cycle, "Necessidade de novo ciclo"));
    expect(fixture.enqueue).not.toHaveBeenCalled();
    expect(fixture.register).toHaveBeenCalledTimes(1);
  });
  it("permite repetir falha de encaminhamento sem repetir a alta", async () => {
    fixture.enqueue.mockRejectedValueOnce(new Error("Falha na fila")).mockResolvedValueOnce(undefined);
    mount(); fireEvent.click(screen.getByText("Outro motivo"));
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "Faltas" } });
    fireEvent.click(screen.getByRole("checkbox")); fireEvent.click(screen.getByRole("button", { name: "Confirmar Alta" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Tentar encaminhamento novamente" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Tentar encaminhamento novamente" }));
    await waitFor(() => expect(fixture.onSuccess).toHaveBeenCalled());
    expect(fixture.register).toHaveBeenCalledTimes(1);
    expect(fixture.enqueue).toHaveBeenCalledTimes(2);
  });
});
