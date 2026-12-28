import React, { useEffect, useState } from "react";
import { collection, doc, addDoc, setDoc, getDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { listenToProducts } from "../services/liveData";
import { addStockToProduct, updateProduct } from "../services/productService";
import { createBarcode, findByBarcode, isPrintableBarcode, normalizeBarcode } from "../utils/barcode";
import LabelModal from "../components/products/LabelModal";
import { confirmAction, notify, notifyError } from "../components/Feedback";

// مكون الموديول الأساسي (تم تحديثه للدارك مود)
const TailwindModal = ({ show, onClose, title, children, footer }) => {
    if (!show) return null;
    return (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center z-[2000] sm:p-4 transition-all duration-300" dir="rtl">
        <div className="bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[90vh] flex flex-col border border-transparent dark:border-gray-700 transition-colors duration-300">
          <div className="flex justify-between items-center p-4 sm:p-5 border-b border-gray-100 dark:border-gray-800">
            <h2 className="text-xl font-black text-gray-800 dark:text-white">{title}</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-red-500 dark:hover:text-red-400 text-2xl font-bold bg-gray-100 dark:bg-gray-800 w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center pb-1 transition-colors">&times;</button>
          </div>
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 text-right custom-scrollbar">{children}</div>
          {footer && (
            <div className="flex justify-end p-4 sm:p-5 border-t border-gray-100 dark:border-gray-800 gap-3 bg-gray-50 dark:bg-gray-900/50 sm:rounded-b-2xl">
              {footer}
            </div>
          )}
        </div>
      </div>
    );
};

function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [openedStock, setOpenedStock] = useState(0);
  
  const [searchTerm, setSearchTerm] = useState("");

  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicateProduct, setDuplicateProduct] = useState(null);

  const [productForm, setProductForm] = useState({
    serial: "",
    name: "",
    wholesalePrice: "",
    sellingPrice: "",
    stock: "",
    barcode: "",
  });
  const [labelProduct, setLabelProduct] = useState(null);

  // جديد: استماع لحظي (onSnapshot) بدل القراءة لمرة واحدة (getDocs).
  // ده بيخلي أي تغيير في Firebase (من الديسكتوب أو من مستخدم ويب تاني)
  // يظهر هنا فورًا من غير ما تحتاج تعمل Refresh للصفحة.
  // كمان بنستبعد أي منتج isDeleted:true عشان المنتجات المحذوفة
  // متفضلش ظاهرة غلط.
  useEffect(() => {
    return listenToProducts((list) => {
      setProducts(list.filter((p) => p.serial !== undefined).sort((a, b) => Number(a.serial) - Number(b.serial)));
      setLoading(false);
    }, () => setLoading(false));
  }, []);

  const executeSave = async (idToUpdate) => {
    try {
      const now = new Date().toISOString();
      const productData = {
        serial: Number(productForm.serial),
        name: productForm.name,
        wholesalePrice: Number(productForm.wholesalePrice),
        sellingPrice: Number(productForm.sellingPrice),
        stock: Number(productForm.stock),
        barcode: normalizeBarcode(productForm.barcode),
      };

      if (idToUpdate) {
        await updateProduct(db, idToUpdate, productData, openedStock);
      } else {
        await addDoc(collection(db, "products"), {
          ...productData,
          createdAt: now,
          updatedAt: now,
          version: 1,
          isDeleted: false,
          deletedAt: null,
          isSynced: true,
          lastSyncedAt: now,
        });
        const purchaseAmount = Number(productForm.wholesalePrice) * Number(productForm.stock);
        if (purchaseAmount > 0) await addDoc(collection(db, "ledger"), {
          title: "بضاعة", type: "expense", amount: purchaseAmount,
          note: `${productForm.name} — ${productForm.stock} قطعة`, source: "product", createdAt: now,
        });
      }
      
      closeAll();
      notify("المنتج اتحفظ");
    } catch (err) {
      notifyError("حدث خطأ أثناء الحفظ: " + err.message);
    }
  };

  const handleUpdateDuplicate = async () => {
    try {
      await addStockToProduct(db, duplicateProduct.id, {
        name: productForm.name,
        wholesalePrice: Number(productForm.wholesalePrice),
        sellingPrice: Number(productForm.sellingPrice),
        stock: Number(productForm.stock),
        barcode: normalizeBarcode(productForm.barcode),
      });
      closeAll();
      notify("المنتج اتحفظ");
    } catch (err) {
      notifyError("حدث خطأ أثناء التحديث: " + err.message);
    }
  };

  const closeAll = () => {
    setShowModal(false);
    setShowDuplicateModal(false);
    setProductForm({ serial: "", name: "", wholesalePrice: "", sellingPrice: "", stock: "", barcode: "" });
    setEditingId(null);
    setDuplicateProduct(null);
    // ملحوظة: مفيش داعي لإعادة تحميل القائمة يدويًا هنا،
    // لأن onSnapshot هيستقبل التغيير ويحدّث القائمة تلقائيًا.
  };

  const saveProduct = async () => {
    const barcode = normalizeBarcode(productForm.barcode);
    if (barcode && !isPrintableBarcode(barcode)) return notifyError("الباركود لازم يكون أرقام أو حروف إنجليزي من غير مسافات.");
    const sameBarcode = findByBarcode(products, barcode);
    if (sameBarcode && sameBarcode.id !== editingId && sameBarcode.name.trim() !== productForm.name.trim()) {
      return notifyError(`الباركود ده مسجل على منتج تاني: ${sameBarcode.name}`);
    }
    const existingProduct = products.find(
      (p) => p.name.trim() === productForm.name.trim()
    );

    if (existingProduct && existingProduct.id !== editingId) {
      setDuplicateProduct(existingProduct);
      setShowDuplicateModal(true); 
      return; 
    }
    await executeSave(editingId);
  };

  // جديد: حذف "ناعم" (Soft Delete) بدل الحذف النهائي.
  // بنفس طريقة الديسكتوب بالظبط: بنحط isDeleted:true بدل ما نمسح
  // المستند. المنتج هيختفي فورًا من الويب والديسكتوب مع بعض،
  // ومش هيرجع تاني إلا لو حد استخدم ميزة الاسترجاع بنفسه من الديسكتوب.
  const deleteProduct = async (id, name) => {
    if (await confirmAction({ title: `حذف المنتج "${name}"؟`, text: "المنتج هيختفي من المخزون." })) {
      try {
        const ref = doc(db, "products", id);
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
        notify("المنتج اتحذف");
      } catch (err) {
        notifyError("حدث خطأ أثناء الحذف: " + err.message);
      }
    }
  };

  const openModal = (product = null) => {
    if (product) {
      setProductForm({ ...product, barcode: product.barcode || "" });
      setEditingId(product.id);
      setOpenedStock(product.stock);
    } else {
      const nextSerial = products.length > 0 ? Math.max(...products.map(p => p.serial)) + 1 : 1;
      setProductForm({ serial: nextSerial, name: "", wholesalePrice: "", sellingPrice: "", stock: "", barcode: "" });
      setEditingId(null);
    }
    setShowModal(true);
  };

  const filteredProducts = products.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    String(p.serial ?? "").includes(searchTerm) ||
    (searchTerm.trim() !== "" && normalizeBarcode(p.barcode).includes(normalizeBarcode(searchTerm)))
  );

  const lowStockCount = products.filter(p => p.stock <= 2).length;

  // ── حسابات ملخص المخزون ──
  const totalWholesale = products.reduce(
    (sum, p) => sum + (parseFloat(p.wholesalePrice) || 0) * (parseInt(p.stock) || 0), 0
  );
  const totalSelling = products.reduce(
    (sum, p) => sum + (parseFloat(p.sellingPrice) || 0) * (parseInt(p.stock) || 0), 0
  );
  const expectedProfit = totalSelling - totalWholesale;

  if (loading) return (
    <div className="flex flex-col justify-center items-center h-[calc(100vh-100px)] transition-colors duration-300">
        <div className="w-12 h-12 border-4 border-blue-200 dark:border-gray-700 border-t-blue-600 dark:border-t-blue-500 rounded-full animate-spin mb-4"></div>
        <p className="text-xl font-bold animate-pulse text-blue-600 dark:text-blue-400">جارٍ جرد المخزون...</p>
    </div>
  );

  return (
    <div className="p-4 md:p-8 min-h-screen transition-colors duration-300 bg-gray-50/50 dark:bg-gray-900 text-right" dir="rtl">
      
      <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center mb-4 md:mb-8 gap-4 mt-2">
          <div>
            <h1 className="text-3xl font-black text-gray-800 dark:text-white tracking-tight">المخزون <span className="text-blue-600 dark:text-blue-500">والبضاعة</span></h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 font-bold mt-1">إدارة المنتجات والتسعير</p>
          </div>
          <button onClick={() => openModal()} className="bg-blue-600 dark:bg-blue-600 text-white max-md:w-full px-6 py-3 md:py-2.5 rounded-xl font-bold shadow-lg shadow-blue-500/30 text-sm hover:bg-blue-700 transition-all whitespace-nowrap">
            + إضافة منتج جديد
          </button>
      </div>

      {lowStockCount > 0 && (
        <div className="bg-red-50 dark:bg-red-900/20 border-r-4 border-red-500 dark:border-red-500 text-red-700 dark:text-red-400 p-4 rounded-2xl mb-4 md:mb-8 shadow-sm flex items-center gap-4 transition-colors duration-300">
            <span className="text-3xl animate-bounce">⚠️</span>
            <div>
                <p className="font-black text-lg mb-1">تنبيه هام بالنواقص!</p>
                <p className="text-sm font-bold">يوجد عدد <span className="font-black text-lg bg-red-200 dark:bg-red-800/50 text-red-900 dark:text-white px-2 py-0.5 rounded-md mx-1">{lowStockCount}</span> منتجات وصل مخزونها إلى 2 أو أقل، يرجى مراجعة الجدول.</p>
            </div>
        </div>
      )}

      {/* ── بانر ملخص المخزون ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4 mb-4 md:mb-6">
        <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 border-r-4 border-r-orange-500 rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1 transition-all duration-300">
          <p className="text-xs uppercase tracking-wider font-bold text-gray-400 dark:text-gray-500 mb-1">إجمالي البضاعة بالجملة</p>
          <p className="text-xl font-black text-orange-600 dark:text-orange-400">{totalWholesale.toLocaleString()} <span className="text-sm">ج</span></p>
          <p className="text-xs text-gray-400 dark:text-gray-500 font-bold mt-1">يعني البضاعة دي كلفتك</p>
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 border-r-4 border-r-green-500 rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1 transition-all duration-300">
          <p className="text-xs uppercase tracking-wider font-bold text-gray-400 dark:text-gray-500 mb-1">لو بعتها كلها بسعر البيع</p>
          <p className="text-xl font-black text-green-600 dark:text-green-400">{totalSelling.toLocaleString()} <span className="text-sm">ج</span></p>
          <p className="text-xs text-gray-400 dark:text-gray-500 font-bold mt-1">الإيراد المتوقع لو باعت كل حاجة</p>
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 border-r-4 border-r-blue-500 rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1 transition-all duration-300">
          <p className="text-xs uppercase tracking-wider font-bold text-gray-400 dark:text-gray-500 mb-1">الربح المتوقع</p>
          <p className="text-xl font-black text-blue-600 dark:text-blue-400">{expectedProfit.toLocaleString()} <span className="text-sm">ج</span></p>
          <p className="text-xs text-gray-400 dark:text-gray-500 font-bold mt-1">سعر البيع − سعر الجملة</p>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 p-3 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 transition-colors duration-300">
          <input 
             type="text" 
             className="w-full border-2 border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 p-4 rounded-xl outline-none focus:border-blue-400 dark:focus:border-blue-500 text-right font-bold text-gray-800 dark:text-gray-100 placeholder-gray-400 transition-colors" 
             placeholder="ابحث بالاسم أو التسلسل أو الباركود..." 
             value={searchTerm} 
             onChange={(e) => setSearchTerm(e.target.value)} 
          />
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden transition-colors duration-300">
        <div className="overflow-x-auto custom-scrollbar">
            <table className="mobile-cards w-full text-right border-collapse min-w-[700px]">
            <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider border-b border-gray-100 dark:border-gray-700">
                <tr>
                <th className="p-4 font-bold">التسلسل</th>
                <th className="p-4 font-bold">البضاعة (الاسم)</th>
                <th className="p-4 font-bold">الباركود</th>
                <th className="p-4 font-bold">سعر الجملة</th>
                <th className="p-4 font-bold">سعر البيع</th>
                <th className="p-4 font-bold">الكمية المتوفرة</th>
                <th className="p-4 font-bold text-center">الإجراءات</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-sm">
                {filteredProducts.length === 0 ? (
                    <tr>
                        <td colSpan="7" className="text-center p-10 text-gray-400 dark:text-gray-500 font-bold">
                            <span className="text-3xl block mb-2">📦</span>
                            لا توجد منتجات مطابقة للبحث
                        </td>
                    </tr>
                ) : (
                    filteredProducts.map((p) => (
                    <tr key={p.id} className={`transition-colors ${p.stock <= 2 ? 'bg-red-50/50 dark:bg-red-900/10 hover:bg-red-100/50 dark:hover:bg-red-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'}`}>
                        <td className="max-md:col-span-1 p-4 font-sans font-bold text-gray-400 dark:text-gray-500">#{p.serial}</td>
                        <td className="max-md:col-span-5 max-md:text-base p-4 font-bold text-gray-800 dark:text-gray-200">{p.name}</td>
                        <td data-label="الباركود" className="max-md:col-span-6 p-4 font-sans text-xs font-bold text-gray-500 dark:text-gray-400">{p.barcode || "—"}</td>
                        <td data-label="سعر الجملة" className="max-md:col-span-2 p-4 font-bold text-orange-600 dark:text-orange-400">{p.wholesalePrice} ج</td>
                        <td data-label="سعر البيع" className="max-md:col-span-2 p-4 font-black text-green-600 dark:text-green-400">{p.sellingPrice} ج</td>
                        <td data-label="الكمية" className="max-md:col-span-2 p-4">
                        <span className={`px-3 py-1.5 rounded-lg text-xs font-black shadow-sm border ${
                            p.stock <= 0 
                            ? 'bg-red-600 border-red-600 text-white' 
                            : p.stock <= 2 
                            ? 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-400 border-red-200 dark:border-red-800/50' 
                            : 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800/50'
                        }`}>
                            {p.stock} حبة
                        </span>
                        </td>
                        <td className="p-4 flex max-md:!flex max-md:flex-wrap justify-center gap-2">
                        <button onClick={() => openModal(p)} className="bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 max-md:flex-1 px-4 py-1.5 max-md:py-2.5 rounded-lg text-xs font-bold hover:bg-gray-200 dark:hover:bg-gray-600 transition-all">تعديل</button>
                        {p.barcode && <button onClick={() => setLabelProduct(p)} className="bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 max-md:flex-1 px-4 py-1.5 max-md:py-2.5 rounded-lg text-xs font-bold hover:bg-purple-100 dark:hover:bg-purple-900/40 transition-all">ملصق</button>}
                        <button onClick={() => deleteProduct(p.id, p.name)} className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 max-md:flex-1 px-4 py-1.5 max-md:py-2.5 rounded-lg text-xs font-bold hover:bg-red-100 dark:hover:bg-red-900/40 transition-all">حذف</button>
                        </td>
                    </tr>
                    ))
                )}
            </tbody>
            </table>
        </div>
      </div>

      {/* ------------------ مودال إضافة وتعديل منتج ------------------ */}
      <TailwindModal show={showModal} onClose={() => setShowModal(false)} title={editingId ? "تعديل بيانات منتج" : "إضافة منتج جديد"}>
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs uppercase tracking-wider font-bold text-gray-500 dark:text-gray-400 mb-1.5 block">التسلسل (تلقائي)</label>
              <input type="number" className="w-full border-2 border-gray-100 dark:border-gray-700 p-3 rounded-xl outline-none font-bold text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 transition-colors" value={productForm.serial} onChange={(e) => setProductForm({ ...productForm, serial: e.target.value })} />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wider font-bold text-blue-600 dark:text-blue-400 mb-1.5 block">اسم البضاعة</label>
              <input className="w-full border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 rounded-xl outline-none font-black text-gray-800 dark:text-white focus:border-blue-500 dark:focus:border-blue-500 transition-colors" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} placeholder="مثال: جراب أيفون 13" />
            </div>
          </div>
          <div>
            <label htmlFor="product-barcode" className="text-xs uppercase tracking-wider font-bold text-purple-600 dark:text-purple-400 mb-1.5 block">الباركود (اختياري)</label>
            <div className="flex gap-2">
              <input id="product-barcode" className="flex-1 min-w-0 border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 rounded-xl outline-none font-bold text-gray-800 dark:text-white focus:border-purple-500 transition-colors" value={productForm.barcode} onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })} placeholder="اقرا الباركود بالجهاز أو اكتبه" />
              <button type="button" onClick={() => setProductForm({ ...productForm, barcode: createBarcode(products) })} className="bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 px-4 rounded-xl text-sm font-bold whitespace-nowrap">اعمل باركود جديد</button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t dark:border-gray-800 pt-5">
            <div>
              <label className="text-xs uppercase tracking-wider font-bold text-orange-600 dark:text-orange-400 mb-1.5 block">سعر الجملة</label>
              <input type="number" className="w-full border-2 border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 rounded-xl outline-none text-center font-bold text-gray-800 dark:text-gray-200 focus:border-orange-400 transition-colors" value={productForm.wholesalePrice} onChange={(e) => setProductForm({ ...productForm, wholesalePrice: e.target.value })} />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wider font-bold text-green-600 dark:text-green-400 mb-1.5 block">سعر البيع</label>
              <input type="number" className="w-full border-2 border-green-200 dark:border-green-800/50 p-3 rounded-xl outline-none text-center font-black text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/10 focus:border-green-500 transition-colors" value={productForm.sellingPrice} onChange={(e) => setProductForm({ ...productForm, sellingPrice: e.target.value })} />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wider font-bold text-blue-600 dark:text-blue-400 mb-1.5 block">الكمية (المخزون)</label>
              <input type="number" className="w-full border-2 border-blue-200 dark:border-blue-800/50 p-3 rounded-xl outline-none text-center font-black text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/10 focus:border-blue-500 transition-colors" value={productForm.stock} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })} />
            </div>
          </div>
          <button onClick={saveProduct} className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold shadow-lg shadow-blue-500/30 mt-4 hover:bg-blue-700 transition-all text-sm tracking-wide">
            حفظ المنتج في المخزن
          </button>
        </div>
      </TailwindModal>

      {labelProduct && <LabelModal product={labelProduct} onClose={() => setLabelProduct(null)} />}

      {/* ------------------ مودال التحذير من تكرار المنتج ------------------ */}
      <TailwindModal 
        show={showDuplicateModal} 
        onClose={() => setShowDuplicateModal(false)} 
        title="تنبيه: منتج مكرر!"
        footer={
            <>
                <button onClick={() => setShowDuplicateModal(false)} className="px-5 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 text-sm transition-colors">
                    إلغاء
                </button>
                <button onClick={handleUpdateDuplicate} className="px-5 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 text-sm shadow-md transition-colors">
                    نعم، دمج مع المنتج
                </button>
            </>
        }
      >
        <div className="py-2">
            <p className="text-gray-700 dark:text-gray-200 font-bold text-lg">المنتج <strong className="text-blue-600 dark:text-blue-400">"{productForm.name}"</strong> موجود بالفعل في المخزون!</p>
            
            <div className="bg-blue-50 dark:bg-blue-900/20 p-5 rounded-xl mt-5 border border-blue-100 dark:border-blue-800/50 transition-colors">
                <p className="text-gray-800 dark:text-white font-black mb-3 text-sm">إذا قمت بالدمج سيحدث التالي:</p>
                <ul className="list-disc list-inside text-sm text-gray-600 dark:text-gray-300 space-y-2 font-medium">
                    <li>سيتم جمع الكمية المدخلة (<span className="font-bold text-green-600 dark:text-green-400">{productForm.stock}</span>) مع المتوفرة حالياً (<span className="font-bold text-blue-600 dark:text-blue-400">{duplicateProduct?.stock}</span>).</li>
                    <li>الإجمالي الجديد سيصبح: <span className="font-black bg-green-200 dark:bg-green-800/50 px-2 py-0.5 rounded text-green-900 dark:text-white mx-1">{Number(productForm.stock) + Number(duplicateProduct?.stock)}</span>حبة.</li>
                    <li>سيتم تحديث الأسعار (سعر البيع والجملة) لتطابق المدخلات الجديدة.</li>
                </ul>
            </div>
        </div>
      </TailwindModal>

    </div>
  );
}

export default ProductsPage;
