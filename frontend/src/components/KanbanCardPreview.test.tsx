import { render, screen } from "@testing-library/react";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { makeCard } from "@/test/fixtures";

const renderPreview = (fields: Parameters<typeof makeCard>[1], isDone = false) =>
  render(
    <KanbanCardPreview
      card={makeCard(1, fields)}
      labels={[]}
      members={[]}
      today="2026-03-10"
      isDone={isDone}
    />
  );

describe("KanbanCardPreview", () => {
  it("renders the title and details", () => {
    renderPreview({ title: "Preview title", details: "Preview details" });
    expect(screen.getByText("Preview title")).toBeInTheDocument();
    expect(screen.getByText("Preview details")).toBeInTheDocument();
  });

  it("marks late cards as overdue unless they are finished", () => {
    const { unmount } = renderPreview({ dueDate: "2026-03-09" });
    expect(screen.getByText(/Overdue/)).toBeInTheDocument();
    unmount();
    renderPreview({ dueDate: "2026-03-09" }, true);
    expect(screen.getByText("9 Mar")).toBeInTheDocument();
    expect(screen.queryByText(/Overdue/)).not.toBeInTheDocument();
  });
});
