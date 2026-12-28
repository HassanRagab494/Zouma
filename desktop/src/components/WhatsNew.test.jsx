import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import WhatsNew, { useWhatsNew } from "./WhatsNew";

function Host() {
  const { open, show, close } = useWhatsNew();
  return <>{open && <WhatsNew onClose={close} />}<button onClick={show}>افتح</button></>;
}

test("الإرشادات بتظهر مرة واحدة وبتتفتح تاني بالزرار", () => {
  localStorage.clear();
  const { unmount } = render(<Host />);
  fireEvent.click(screen.getByText("تمام، فهمت"));
  expect(screen.queryByRole("dialog")).toBeNull();
  unmount();
  render(<Host />);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByText("افتح"));
  expect(screen.getByRole("dialog")).toBeTruthy();
});
