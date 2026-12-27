import { fireEvent, render, screen } from "@testing-library/react";
import LedgerPage from "../pages/LedgerPage";
import { repositories } from "../repositories";
import { verifyPassword } from "../utils/passwordHash";

jest.mock("../utils/passwordHash", () => ({ verifyPassword: jest.fn() }));
jest.mock("../hooks/useLocalDatabaseChange", () => ({ useLocalDatabaseChange: () => {} }));
jest.mock("../repositories", () => ({ repositories: { ledger: { getAll: jest.fn() } } }));

const rows = [
  { id: "a", title: "تحصيل", type: "income", amount: 23585 },
  { id: "b", title: "بضاعة", type: "expense", amount: 18535 },
];

beforeEach(() => {
  window.scrollTo = jest.fn();
  verifyPassword.mockImplementation(async (password) => password === "right");
  repositories.ledger.getAll.mockImplementation(async () => rows.map((row) => ({ ...row, createdAt: new Date().toISOString() })));
});

const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const submitPassword = (value) => {
  fireEvent.change(screen.getByPlaceholderText("باسورد الأرقام"), { target: { value } });
  click("إظهار");
};
const expectHidden = (container) => {
  expect(screen.getAllByText("••••••")).toHaveLength(5); // 3 totals + 2 rows
  expect(container.innerHTML).not.toMatch(/23,?585|18,?535|5,050/);
};

test("totals and row amounts stay hidden until the right password", async () => {
  const { container, unmount } = render(<LedgerPage />);
  await screen.findAllByText("تعديل");
  expectHidden(container);

  click("إظهار الأرقام");
  submitPassword("wrong");
  await screen.findByText("الباسورد غلط");
  expectHidden(container);

  submitPassword("right");
  await screen.findByText("5,050 ج");
  expect(screen.getAllByText("23,585 ج")).toHaveLength(2);
  expect(screen.getAllByText("18,535 ج")).toHaveLength(2);

  unmount();
  const reopened = render(<LedgerPage />);
  await screen.findAllByText("تعديل");
  expectHidden(reopened.container);
});

test("editing needs the password, and hiding clears the amount from the form", async () => {
  const { container } = render(<LedgerPage />);
  await screen.findAllByText("تعديل");
  fireEvent.click(screen.getAllByText("تعديل")[0]);
  expect(screen.getByPlaceholderText("المبلغ")).toHaveValue(null);
  submitPassword("right");
  await screen.findByText("5,050 ج");

  fireEvent.click(screen.getAllByText("تعديل")[0]);
  expect(screen.getByPlaceholderText("المبلغ")).toHaveValue(23585);
  click("إخفاء الأرقام");
  expect(screen.getByPlaceholderText("المبلغ")).toHaveValue(null);
  expectHidden(container);
});
