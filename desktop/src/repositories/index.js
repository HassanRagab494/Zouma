import CategoriesRepository from "./CategoriesRepository";
import CustomersRepository from "./CustomersRepository";
import ExpensesRepository from "./ExpensesRepository";
import InvoicesRepository from "./InvoicesRepository";
import LedgerRepository from "./LedgerRepository";
import ProductsRepository from "./ProductsRepository";
import PurchasesRepository from "./PurchasesRepository";
import SettingsRepository from "./SettingsRepository";
import SuppliersRepository from "./SuppliersRepository";
import UsersRepository from "./UsersRepository";

export const repositories = {
  users: new UsersRepository(),
  products: new ProductsRepository(),
  customers: new CustomersRepository(),
  suppliers: new SuppliersRepository(),
  categories: new CategoriesRepository(),
  invoices: new InvoicesRepository(),
  purchases: new PurchasesRepository(),
  expenses: new ExpensesRepository(),
  settings: new SettingsRepository(),
  ledger: new LedgerRepository(),
};

export {
  CategoriesRepository,
  CustomersRepository,
  ExpensesRepository,
  InvoicesRepository,
  LedgerRepository,
  ProductsRepository,
  PurchasesRepository,
  SettingsRepository,
  SuppliersRepository,
  UsersRepository,
};
