import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatSidebar } from "@/components/ChatSidebar";

const renderChat = (onSend = vi.fn().mockResolvedValue(true)) => {
  render(<ChatSidebar messages={[]} onSend={onSend} canEdit />);
  return { onSend, input: screen.getByLabelText("Chat message") };
};

describe("ChatSidebar", () => {
  it("renders messages", () => {
    const messages = [
      { role: "assistant", content: "Hello there." } as const,
      { role: "user", content: "Create a card." } as const,
    ];
    render(<ChatSidebar messages={messages} onSend={vi.fn()} canEdit />);
    expect(screen.getByText("Hello there.")).toBeInTheDocument();
    expect(screen.getByText("Create a card.")).toBeInTheDocument();
  });

  it("sends with the button or Enter, but not Shift+Enter", async () => {
    const { onSend, input } = renderChat();
    await userEvent.type(input, " Add a card ");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).toHaveBeenLastCalledWith("Add a card");
    expect(input).toHaveValue("");

    await userEvent.type(input, "One{Shift>}{Enter}{/Shift}Two{Enter}");
    expect(onSend).toHaveBeenLastCalledWith("One\nTwo");
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it("ignores empty messages", async () => {
    const { onSend, input } = renderChat();
    await userEvent.type(input, "   {Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("waits for a reply before sending again", async () => {
    const { onSend, input } = renderChat(vi.fn(() => new Promise<boolean>(() => {})));
    await userEvent.type(input, "One{Enter}Two{Enter}");
    expect(onSend).toHaveBeenCalledOnce();
    expect(input).toHaveValue("Two");
    expect(screen.getByRole("button", { name: "Sending" })).toBeDisabled();
  });

  it("gives the message back if sending fails", async () => {
    const { input } = renderChat(vi.fn().mockResolvedValue(false));
    await userEvent.type(input, "Try this{Enter}");
    expect(input).toHaveValue("Try this");
  });

  it("tells viewers that it cannot make changes", () => {
    render(<ChatSidebar messages={[]} onSend={vi.fn()} canEdit={false} />);
    expect(screen.getByText(/cannot make changes/)).toBeInTheDocument();
  });
});
