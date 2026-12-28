import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Sidebar from "./Sidebar";

test("القائمة المصغرة بتعرض اسم الصفحة لما تقف على الأيقونة", () => {
  localStorage.setItem("userData", JSON.stringify({ role: "super_admin" }));
  render(<MemoryRouter><Sidebar collapsed /></MemoryRouter>);
  expect(screen.getByTitle("المخزون")).toHaveAttribute("href", "/products");
});

test("الموظف بيشوف الصفحات المسموحة ليه بس", () => {
  localStorage.setItem("userData", JSON.stringify({ role: "employee", permissions: ["orders"] }));
  render(<MemoryRouter><Sidebar /></MemoryRouter>);
  expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["الطلبات"]);
});
