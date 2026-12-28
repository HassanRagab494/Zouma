import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import Feedback, { confirmAction, notify, notifyError } from "./Feedback";

const ask = () => {
  let answer;
  act(() => { answer = confirmAction({ title: "حذف المنتج؟" }); });
  return answer;
};

test("الحذف مابيتمش غير بعد الموافقة", async () => {
  render(<Feedback />);
  const accepted = ask();
  fireEvent.click(screen.getByText("حذف"));
  expect(await accepted).toBe(true);
  expect(screen.queryByRole("alertdialog")).toBeNull();

  const refused = ask();
  fireEvent.click(screen.getByText("رجوع"));
  expect(await refused).toBe(false);

  const escaped = ask();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(await escaped).toBe(false);
});

test("رسالة النجاح بتختفي قبل رسالة الخطأ", () => {
  jest.useFakeTimers();
  render(<Feedback />);
  act(() => { notify("اتحفظ"); notifyError("ماتحفظش"); });
  act(() => { jest.advanceTimersByTime(4000); });
  expect(screen.queryByText("اتحفظ")).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent("ماتحفظش");
  act(() => { jest.advanceTimersByTime(5000); });
  expect(screen.queryByRole("alert")).toBeNull();
  jest.useRealTimers();
});
