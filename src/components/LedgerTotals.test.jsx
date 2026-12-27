import { fireEvent, render, screen } from "@testing-library/react";
import { onSnapshot } from "firebase/firestore";
import LedgerPage from "../pages/LedgerPage";
import { verifyPassword } from "../utils/passwordHash";

jest.mock("../utils/passwordHash", () => ({ verifyPassword: jest.fn() }));
jest.mock("../firebaseConfig", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  addDoc: jest.fn(), collection: jest.fn(), deleteDoc: jest.fn(), doc: jest.fn(), onSnapshot: jest.fn(),
  orderBy: jest.fn(), query: jest.fn(), serverTimestamp: jest.fn(), updateDoc: jest.fn(),
}));

const rows = [
  { id: "a", title: "تحصيل", type: "income", amount: 23585 },
  { id: "b", title: "بضاعة", type: "expense", amount: 18535 },
];

beforeEach(() => {
  window.scrollTo = jest.fn();
  verifyPassword.mockImplementation(async (password) => password === "right");
  onSnapshot.mockImplementation((_query, next) => {
    next({ docs: rows.map(({ id, ...data }) => ({ id, data: () => ({ ...data, createdAt: new Date().toISOString() }) })) });
    return () => {};
  });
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
  expectHidden(render(<LedgerPage />).container);
});

test("editing needs the password, and hiding clears the amount from the form", async () => {
  const { container } = render(<LedgerPage />);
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
