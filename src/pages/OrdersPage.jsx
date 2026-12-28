import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { collection, addDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { listenToClients, listenToProducts, newestFirst } from "../services/liveData";
import { saveOrder as saveOrderToDb, removeOrder, changeOrderStatus, returnOrderItems, cancelOrderReturn } from "../services/orderService";
import { localDate } from "../utils/localDate";
import { invoiceMessage, reminderMessage, whatsAppNumber, whatsAppUrl } from "../utils/whatsapp";

import OrdersHeader   from "../components/orders/OrdersHeader";
import ClientCard     from "../components/orders/ClientCard";
import ClientModal    from "../components/orders/ClientModal";
import OrderModal     from "../components/orders/OrderModal";
import NotesModal     from "../components/orders/NotesModal";
import ReturnModal    from "../components/orders/ReturnModal";

// دالة مش ثابت: كل أوردر جديد لازم يبدأ بأصناف فاضية وتاريخ النهاردة
const createEmptyOrderForm = () => ({
  items: [{ productId: "", name: "", price: "", qty: 1, searchQuery: "", showDropdown: false }],
  discountPercentage: 0,
  paidAmount: 0,
  total: 0,
  status: "NEW",
  date: localDate(),
  notes: "",
});

function OrdersPage() {
  const [clients, setClients]                 = useState([]);
  const [availableProducts, setAvailableProducts] = useState([]);
  const [loading, setLoading]                 = useState(true);

  const [searchTerm, setSearchTerm]           = useState("");
  const [sortBy, setSortBy]                   = useState("recent");
  const [statusFilter, setStatusFilter]       = useState("ALL");

  const [showClientModal, setShowClientModal] = useState(false);
  const [modalClient, setModalClient]         = useState(null);
  const [clientForm, setClientForm]           = useState({ name: "", phone: "", phone2: "", address: "", dob: "" });

  const [showOrderModal, setShowOrderModal]   = useState(false);
  const [modalOrder, setModalOrder]           = useState(null);
  const [currentClientId, setCurrentClientId] = useState(null);
  const [orderForm, setOrderForm]             = useState(createEmptyOrderForm);
  const savingOrder = useRef(false);

  const [returning, setReturning]             = useState(null); // { client, order, index }
  const [notesModal, setNotesModal]           = useState({ show: false, notes: "", clientName: "", orderDate: "" });
  const [successMessage, setSuccessMessage]   = useState("");
  const [copiedPhone, setCopiedPhone]         = useState(null);

  /* realtime listeners */
  useEffect(() => listenToClients((list) => {
    setClients(newestFirst(list));
    setLoading(false);
  }, () => setLoading(false)), []);

  useEffect(() => listenToProducts(setAvailableProducts), []);

  /* helpers */
  const showSuccess = (msg) => { setSuccessMessage(msg); setTimeout(() => setSuccessMessage(""), 2000); };

  const openWhatsApp = (phone, text) => {
    if (!whatsAppNumber(phone)) return alert("العميل ده مالوش رقم تليفون مسجل.");
    return window.open(whatsAppUrl(phone, text), "_blank", "noopener,noreferrer");
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedPhone(text);
    setTimeout(() => setCopiedPhone(null), 2000);
  };

  /* client actions */
  const openNewClientModal = () => {
    setModalClient(null);
    setClientForm({ name: "", phone: "", phone2: "", address: "", dob: "" });
    setShowClientModal(true);
  };

  const openEditClientModal = (client) => {
    setModalClient(client);
    setClientForm({ ...client });
    setShowClientModal(true);
  };

  const saveClient = async () => {
    try {
      if (modalClient) {
        const ref = doc(db, "clients", modalClient.id);
        const existingSnap = await getDoc(ref);
        const existing = existingSnap.exists() ? existingSnap.data() : {};
        const now = new Date().toISOString();
        // الأوردرات مش جزء من الفورم، عشان نسخة قديمة منها ماتتكتبش فوق الجديدة
        const { id: _id, orders: _orders, ...clientData } = clientForm;
        await setDoc(ref, {
          ...clientData,
          updatedAt: now,
          version: Number(existing.version || 0) + 1,
          isDeleted: false,
          deletedAt: null,
          isSynced: true,
          lastSyncedAt: now,
        }, { merge: true });
        setShowClientModal(false);
      } else {
        const now = new Date().toISOString();
        const ref = await addDoc(collection(db, "clients"), {
          ...clientForm,
          clientCode: Math.floor(1000 + Math.random() * 9000).toString(),
          orders: [],
          createdAt: now,
          updatedAt: now,
          version: 1,
          isDeleted: false,
          deletedAt: null,
          isSynced: true,
          lastSyncedAt: now,
        });
        setShowClientModal(false);
        openOrderModal(ref.id);
      }
    } catch (err) { alert(err.message); }
  };

  const deleteClient = async (clientId, clientName) => {
    if (!window.confirm(`هل أنت متأكد من حذف العميل "${clientName}"؟`)) return;
    try {
      const ref = doc(db, "clients", clientId);
      const existingSnap = await getDoc(ref);
      const existing = existingSnap.exists() ? existingSnap.data() : {};
      const deletedAt = new Date().toISOString();
      await setDoc(ref, {
        isDeleted: true,
        deletedAt,
        updatedAt: deletedAt,
        version: Number(existing.version || 0) + 1,
        isSynced: true,
        lastSyncedAt: deletedAt,
      }, { merge: true });
    } catch (err) { alert("خطأ في الحذف"); }
  };

  /* order actions */
  const openOrderModal = useCallback((clientId, order = null, orderIndex = null) => {
    setCurrentClientId(clientId);
    setModalOrder(orderIndex !== null ? { order, index: orderIndex } : null);
    if (order) {
      const formattedItems = (order.items || [{ productId: "", name: "أوردر", price: order.total, qty: 1 }])
        .map((i) => ({ ...i, searchQuery: i.name || "", showDropdown: false }));
      setOrderForm({ ...order, paidAmount: order.paidAmount || 0, items: formattedItems, status: order.status || "NEW", date: order.date || localDate(), notes: order.notes || "" });
    } else {
      setOrderForm(createEmptyOrderForm());
    }
    setShowOrderModal(true);
  }, []);

  const saveOrder = async () => {
    // منع تسجيل الأوردر مرتين لو اتضغط على الحفظ أكتر من مرة
    if (savingOrder.current) return;
    savingOrder.current = true;
    try {
      await saveOrderToDb(db, {
        clientId: currentClientId,
        form: orderForm,
        products: availableProducts,
        editing: modalOrder,
      });
      setShowOrderModal(false);
    } catch (err) { alert(err.message); }
    finally { savingOrder.current = false; }
  };

  const deleteOrder = async (clientId, orderIndex) => {
    if (!window.confirm("حذف الفاتورة؟ (سيتم إرجاع البضاعة للمخزون تلقائياً إذا لم يتم تسليمها)")) return;
    try {
      const order = clients.find((c) => c.id === clientId).orders[orderIndex];
      await removeOrder(db, { clientId, order, index: orderIndex });
    } catch (err) { alert("خطأ في حذف الفاتورة: " + err.message); }
  };

  const saveReturn = async ({ lines, refund }) => {
    const { client, order, index } = returning;
    await returnOrderItems(db, { clientId: client.id, order, index, lines, refund, products: availableProducts });
    setReturning(null);
    showSuccess("المرتجع اتسجل");
  };

  const cancelReturn = async (returnId) => {
    const { client, order, index } = returning;
    await cancelOrderReturn(db, { clientId: client.id, order, index, returnId });
    setReturning(null);
    showSuccess("المرتجع اتلغى");
  };

  const updateStatusQuickly = async (clientId, orderIndex, newStatus) => {
    try {
      const order = clients.find((c) => c.id === clientId).orders[orderIndex];
      await changeOrderStatus(db, { clientId, order, index: orderIndex, status: newStatus });
      showSuccess("تم تحديث حالة الأوردر");
    } catch (err) { alert("خطأ في التحديث: " + err.message); }
  };

  /* processed clients */
  const processedClients = useMemo(() => {
    let filtered = clients.filter(
      (c) =>
        c.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.phone?.includes(searchTerm) ||
        (c.clientCode && c.clientCode.includes(searchTerm))
    );
    if (statusFilter !== "ALL")
      filtered = filtered.filter((c) => c.orders?.some((o) => o.status === statusFilter));

    const now = new Date();
    const startOfMonth   = new Date(now.getFullYear(), now.getMonth(), 1);
    const threeMonthsAgo = new Date(); threeMonthsAgo.setMonth(now.getMonth() - 3);

    return [...filtered].sort((a, b) => {
      const sum = (c, limit) => c.orders?.filter((o) => !limit || new Date(o.date) >= limit).reduce((s, o) => s + parseFloat(o.total || 0), 0) || 0;
      if (sortBy === "thisMonth")   return sum(b, startOfMonth) - sum(a, startOfMonth);
      if (sortBy === "threeMonths") return sum(b, threeMonthsAgo) - sum(a, threeMonthsAgo);
      if (sortBy === "allTime")     return sum(b, null) - sum(a, null);
      if (sortBy === "recent") {
        const da = a.orders?.length ? new Date(a.orders[a.orders.length - 1].date).getTime() : 0;
        const db_ = b.orders?.length ? new Date(b.orders[b.orders.length - 1].date).getTime() : 0;
        return db_ - da;
      }
      return 0;
    });
  }, [clients, searchTerm, sortBy, statusFilter]);

  /* render */
  if (loading)
    return (
      <div className="flex flex-col justify-center items-center h-[calc(100vh-100px)] transition-colors duration-300">
        <div className="w-12 h-12 border-4 border-blue-200 dark:border-gray-700 border-t-blue-600 dark:border-t-blue-500 rounded-full animate-spin mb-4" />
        <p className="text-xl font-bold animate-pulse text-blue-600 dark:text-blue-400">جارٍ جلب البيانات...</p>
      </div>
    );

  return (
    <div className="p-4 md:p-8 min-h-screen transition-colors duration-300 bg-gray-50/50 dark:bg-gray-900 text-right" dir="rtl">

      <OrdersHeader
        searchTerm={searchTerm}   setSearchTerm={setSearchTerm}
        sortBy={sortBy}           setSortBy={setSortBy}
        statusFilter={statusFilter} setStatusFilter={setStatusFilter}
        onNewClient={openNewClientModal}
      />

      {successMessage && (
        <div className="bg-green-500/10 border border-green-500/20 text-green-600 dark:text-green-400 p-3 rounded-xl mb-6 text-center font-bold animate-pulse">
          {successMessage}
        </div>
      )}

      {/* كروت العملاء */}
      <div className="grid gap-6">
        {processedClients.length === 0 ? (
          <div className="text-center text-gray-400 dark:text-gray-500 mt-10 font-bold bg-white dark:bg-gray-800 p-8 rounded-2xl border border-dashed dark:border-gray-700">
            لا توجد بيانات مطابقة للبحث
          </div>
        ) : (
          processedClients.map((client) => (
            <ClientCard
              key={client.id}
              client={client}
              copiedPhone={copiedPhone}
              onCopyPhone={copyToClipboard}
              onOpenWhatsApp={openWhatsApp}
              onEditClient={openEditClientModal}
              onDeleteClient={deleteClient}
              onNewOrder={(id) => openOrderModal(id)}
              onEditOrder={openOrderModal}
              onDeleteOrder={deleteOrder}
              onUpdateStatus={updateStatusQuickly}
              onReturnOrder={(c, order, index) => setReturning({ client: c, order, index })}
              onSendInvoice={(c, order) => openWhatsApp(c.phone || c.phone2, invoiceMessage(c, order))}
              onSendReminder={(c) => openWhatsApp(c.phone || c.phone2, reminderMessage(c))}
              onShowNotes={({ notes, clientName, orderDate }) =>
                setNotesModal({ show: true, notes, clientName, orderDate })
              }
            />
          ))
        )}
      </div>

      {/* المودالات */}
      <ClientModal
        show={showClientModal}
        onClose={() => setShowClientModal(false)}
        modalClient={modalClient}
        clientForm={clientForm}
        setClientForm={setClientForm}
        onSave={saveClient}
      />

      <OrderModal
        show={showOrderModal}
        onClose={() => setShowOrderModal(false)}
        orderForm={orderForm}
        setOrderForm={setOrderForm}
        onSave={saveOrder}
        currentClientId={currentClientId}
        clients={clients}
        availableProducts={availableProducts}
      />

      {returning && (
        <ReturnModal
          client={returning.client}
          order={returning.order}
          products={availableProducts}
          onClose={() => setReturning(null)}
          onSave={saveReturn}
          onCancelReturn={cancelReturn}
        />
      )}

      <NotesModal
        show={notesModal.show}
        onClose={() => setNotesModal({ show: false, notes: "", clientName: "", orderDate: "" })}
        notes={notesModal.notes}
        clientName={notesModal.clientName}
        orderDate={notesModal.orderDate}
      />
    </div>
  );
}

export default OrdersPage;
