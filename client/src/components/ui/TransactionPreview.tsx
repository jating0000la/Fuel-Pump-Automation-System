const currency=(value:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value);
export default function TransactionPreview({gross,discount,paid,balance,isPayment=false}:{gross:number;discount:number;paid:number;balance:number;isPayment?:boolean}) {
  const final=Math.round((gross-discount)*100)/100;
  const items=isPayment ? [['Current balance',balance],['Payment received',paid],['Balance after payment',balance-paid]] as const
    : [['Gross amount',gross],['Discount',discount],['Final amount',final],['Paid now',paid],['Remaining on this entry',final-paid],['Balance after entry',balance+final-paid]] as const;
  return <section aria-label="Transaction preview" className="md:col-span-2 rounded-xl bg-brand-50 border border-brand-200 p-4"><h4 className="font-semibold mb-3">Transaction Preview</h4><dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">{items.map(([label,value])=><div key={label}><dt className="text-xs text-ink-600">{label}</dt><dd className={`font-semibold mt-1 ${value<0?'text-red-700':''}`}>{currency(value)}</dd></div>)}</dl></section>;
}
