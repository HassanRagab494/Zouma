import BaseRepository from "./BaseRepository";

class LedgerRepository extends BaseRepository {
  constructor() {
    super("ledger");
  }

  // الموقع بيمسح حركة الدفتر نهائياً ومابيبصش على isDeleted، فلازم الحذف هنا يبقى نهائي برضه
  delete(id) {
    return this.hardDelete(id);
  }
}

export default LedgerRepository;
