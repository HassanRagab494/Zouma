import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Sidebar from "./Sidebar";

const renderSidebar = (open) => {
  const onClose = jest.fn();
  render(<MemoryRouter><Sidebar open={open} onClose={onClose} /></MemoryRouter>);
  return onClose;
};

beforeEach(() => localStorage.setItem("userData", JSON.stringify({ role: "super_admin" })));

test("القائمة بتقفل بعد اختيار صفحة أو الضغط بره أو Escape", () => {
  const onClose = renderSidebar(true);
  fireEvent.click(screen.getByText("المخزون"));
  fireEvent.click(screen.getByTestId("menu-backdrop"));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(3);
});

test("وهي مقفولة مفيش طبقة فوق الصفحة", () => {
  const onClose = renderSidebar(false);
  expect(screen.queryByTestId("menu-backdrop")).toBeNull();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
});
