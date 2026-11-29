import useDraftState from '../hooks/useDraftState';
import ValidatedForm from '../components/ui/ValidatedForm';
import SelectControl from '../components/ui/SelectControl';
import { paymentModeLabel } from '../services/labels';
import { useProducts, useSalesEntries, useSaveSalesEntry, useSaveProduct } from '../hooks';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card, { CardHeader } from '../components/ui/Card';
import Table from '../components/ui/Table';
import Tabs from '../components/ui/Tabs';
import Correction from '../components/ui/Correction';

export default function ProductSales() {
  const { data: products = [] } = useProducts();
  const { data: entries = [] } = useSalesEntries();
  const saleMut = useSaveSalesEntry();
  const productMut = useSaveProduct();
  const { notify } = useToast();
  const [productForm, setProductForm] = useDraftState('product-new', { sku_code:'',name:'',quantity:'',rate:'' }, {label:'New product',page:'/products',scope:'master'});
  const [saleForm, setSaleForm] = useDraftState('product-sale', { product_id:'', quantity:'', mode:'cash' }, {label:'Product sale',page:'/products',scope:'shift'});
  const selected = products.find(p => String(p.id) === saleForm.product_id);
  const amount = Math.round((Number(saleForm.quantity) || 0) * (selected?.rate ?? 0) * 100) / 100;
  const modes = ['cash','upi','fleet_card','bank_card','bank_transfer','others'];
  function addProduct() {
    productMut.mutate({ body: { ...productForm, quantity:Number(productForm.quantity),rate:Number(productForm.rate) } }, {
      onSuccess: product => { notify('Product added', 'success'); setProductForm({sku_code:'',name:'',quantity:'',rate:''}); setSaleForm(form => ({...form,product_id:String(product.id)})); },
      onError: (error: Error) => notify(error.message,'error'),
    });
  }
  function recordSale() {
    if (!selected || Number(saleForm.quantity) <= 0) { notify('Choose a product and positive quantity', 'error'); return; }
    saleMut.mutate({ product_id:selected.id,quantity:Number(saleForm.quantity),mode:saleForm.mode }, {
      onSuccess: () => { notify('Sale recorded','success'); setSaleForm({...saleForm,quantity:''}); },
      onError: (error: Error) => notify(error.message,'error'),
    });
  }
  return <div className="space-y-6"><Tabs tabs={[{id:'entry',label:'Record Sales'},{id:'all',label:'All Sales'},{id:'products',label:'All Products'}]} defaultTab="entry">{active => <>
    {active === 'entry' && <>
      <Card><CardHeader title="Add Product" /><ValidatedForm onSubmit={addProduct} error={productMut.error}><div className="grid md:grid-cols-4 gap-4">
        <Input label="SKU Code *" value={productForm.sku_code} onChange={e => setProductForm({...productForm,sku_code:e.target.value.toUpperCase()})} />
        <Input label="Item Name *" value={productForm.name} onChange={e => setProductForm({...productForm,name:e.target.value})} />
        <Input label="Qty in Stock *" type="number" min="0" step="0.01" value={productForm.quantity} onChange={e => setProductForm({...productForm,quantity:e.target.value})} />
        <Input label="Rate (₹) *" type="number" min="0.01" step="0.01" value={productForm.rate} onChange={e => setProductForm({...productForm,rate:e.target.value})} />
      </div><div className="form-actions mt-4 flex justify-end"><Button type="submit" loading={productMut.isPending}>Add Product</Button></div></ValidatedForm></Card>
      <Card><CardHeader title="Record Sales" subtitle="Choose an item to use its saved rate. Set stock and rates for existing items in All Products." /><ValidatedForm onSubmit={recordSale} error={saleMut.error}><div className="grid md:grid-cols-4 gap-4">
        <div><SelectControl label="Product *" required className="input" value={saleForm.product_id} onChange={e => setSaleForm({...saleForm,product_id:e.target.value})}>
          <option value="">Select product...</option>{products.map(p => <option key={p.id} value={p.id}>{p.sku_code} · {p.name}</option>)}
        </SelectControl><p className="text-xs mt-2">Available: {selected?.quantity ?? '—'} · Rate: ₹{selected?.rate.toFixed(2) ?? '—'}</p></div>
        <Input label="Quantity *" type="number" min="0.01" max={selected?.quantity} step="0.01" value={saleForm.quantity} onChange={e => setSaleForm({...saleForm,quantity:e.target.value})} />
        <Input label="Amount (₹)" readOnly value={amount.toFixed(2)} />
        <div><SelectControl label="Payment Mode" className="input" value={saleForm.mode} onChange={e => setSaleForm({...saleForm,mode:e.target.value})}>{modes.map(m => <option key={m} value={m}>{paymentModeLabel(m)}</option>)}</SelectControl></div>
      </div><div className="form-actions mt-4 flex justify-end"><Button type="submit" loading={saleMut.isPending}>Save Sale</Button></div></ValidatedForm></Card>
    </>}
    {active !== 'products' && <Card><CardHeader title={active === 'all' ? 'All Sales' : 'Recent Sales'} /><Table data={active === 'all' ? entries : entries.slice(0,10)} columns={[
      {key:'shift_date',header:'Date'},{key:'product_name',header:'Product'},{key:'quantity',header:'Qty'},{key:'unit_rate',header:'Rate',render:r => `₹${Number(r.unit_rate ?? r.amount/r.quantity).toFixed(2)}`},{key:'amount',header:'Amount',render:r => `₹${r.amount.toFixed(2)}`},{key:'mode',header:'Mode',render:r => paymentModeLabel(r.mode)},
      {key:'correct',header:'Correction',render:r => <Correction path={`/products/entries/${r.id}`} values={{product_id:r.product_id ?? products.find(p => p.name === r.product_name && p.pack_size === r.pack_size)?.id,quantity:r.quantity,mode:r.mode}} fields={[{key:'quantity',label:'Quantity',type:'number'},{key:'mode',label:'Mode',options:modes}]} />},
    ]} /></Card>}
    {active === 'products' && <Card><CardHeader title="All Products" subtitle="Correct stock quantities or set rates for existing products" /><Table data={products} columns={[
      {key:'sku_code',header:'SKU Code'},{key:'name',header:'Item Name'},{key:'quantity',header:'Qty in Stock'},{key:'rate',header:'Rate',render:r => `₹${r.rate.toFixed(2)}`},
      {key:'correct',header:'Correction',render:r => <Correction path={`/products/${r.id}`} values={{sku_code:r.sku_code,name:r.name,quantity:r.quantity,rate:r.rate}} fields={[{key:'sku_code',label:'SKU Code'},{key:'name',label:'Item Name'},{key:'quantity',label:'Qty in Stock',type:'number'},{key:'rate',label:'Rate',type:'number'}]} />},
    ]} /></Card>}
  </>}</Tabs></div>;
}
