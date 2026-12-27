import BaseRepository from "./BaseRepository";

class CustomersRepository extends BaseRepository {
  constructor() {
    super("customers");
  }
}

export default CustomersRepository;
