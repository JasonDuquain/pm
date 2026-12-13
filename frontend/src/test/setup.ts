import "@testing-library/jest-dom";
import { afterEach, vi } from "vitest";

// jsdom does not implement modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};

afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = "";
});
