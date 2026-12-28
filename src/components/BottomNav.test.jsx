import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import BottomNav from "./BottomNav";

const renderNav = (user) => {
  localStorage.setItem("userData", JSON.stringify(user));
  render(<MemoryRouter><BottomNav /></MemoryRouter>);
};

test("باقي الصفحات بتفتح من المزيد وبتقفل بعد الاختيار أو الضغط بره أو Escape", () => {
  renderNav({ role: "super_admin" });
  const more = screen.getByText("المزيد");
  expect(screen.queryByText("الدفتر")).toBeNull();

  fireEvent.click(more);
  fireEvent.click(screen.getByText("الدفتر"));
  expect(screen.queryByText("الدفتر")).toBeNull();

  fireEvent.click(more);
  fireEvent.click(screen.getByTestId("menu-backdrop"));
  expect(screen.queryByText("الدفتر")).toBeNull();

  fireEvent.click(more);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByText("الدفتر")).toBeNull();
});

test("موظف بصفحات قليلة مش محتاج زرار المزيد", () => {
  renderNav({ role: "employee", permissions: ["orders", "clients"] });
  expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["الطلبات", "العملاء", "دفتر الأرقام"]);
  expect(screen.queryByText("المزيد")).toBeNull();
});
