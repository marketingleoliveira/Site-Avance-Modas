import { EmailLink } from "@/components/admin/EmailComposer";
import {
 UserRound,
 Truck,
 Settings2
} from "lucide-react";

import WholesaleTracking from "./WholesaleTracking";
import WholesaleStockReview from "./WholesaleStockReview";
import { useState, useEffect } from "react";
import { wholesaleApi } from "@/lib/commercial-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Package, Eye, RefreshCw, Loader2, FileText, ClipboardCheck, Trash2, Plus, Minus } from "lucide-react";
import { downloadOrderGuidePdf, downloadOrderStockPdf } from "@/lib/wholesale-order-exports";
import { Input } from "@/components/ui/input";
import WholesaleOrderProductPicker, { type PickerCartItem } from "./WholesaleOrderProductPicker";

interface CartItemData {
  title: string;
  variantTitle: string;
  quantity: number;
  price: string;
  currencyCode: string;
  selectedOptions: Array<{ name: string; value: string }>;
  imageUrl: string | null;
}

interface WholesaleOrder {
  id: string;
  order_number?: string | null;
  created_at: string;
  updated_at: string;
  customer_name: string;
  customer_email: string;
  customer_whatsapp: string;
  cart_items: CartItemData[];
  total_amount: number;
  status: string;
  admin_notes: string | null;
  currency_code: string;
  customer_document?: string | null;
  payment_method?: string | null;
  shipping_address?: Record<string, unknown> | null;
  shipping_cost?: number | null;
  shipping_region?: string | null;
}

const statusLabels: Record<string, string> = {
  pendente: "Pendente",
  em_contato: "Em Contato",
  finalizado: "Finalizado",
  cancelado: "Cancelado",
};

const statusColors: Record<string, string> = {
  pendente: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  em_contato: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  finalizado: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  cancelado: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
};

const WholesaleOrdersManager = () => {
  const [orders, setOrders] = useState<WholesaleOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<WholesaleOrder | null>(null);
  // WHOLESALE_DETAIL_TABS_V1

  const [detailTab,setDetailTab]=useState<
    "customer"|"products"|"stock"|"tracking"|"management"
  >("customer");

  const [adminNotes, setAdminNotes] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [editedItems, setEditedItems] = useState<CartItemData[]>([]);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const { data, error } = await wholesaleApi.list(filterStatus);
      if (error) throw error;
      setOrders((data as unknown as WholesaleOrder[]) || []);
    } catch (error) {
      console.error("Error fetching orders:", error);
      toast.error("Erro ao carregar solicitações");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [filterStatus]);

  const handleOpenOrder = (order: WholesaleOrder) => {
    setSelectedOrder(order);
    setDetailTab("customer");
    setAdminNotes(order.admin_notes || "");
    setNewStatus(order.status);
    setEditedItems(JSON.parse(JSON.stringify(order.cart_items || [])));
  };

  const editedTotal = editedItems.reduce(
    (sum, item) => sum + parseFloat(item.price || "0") * (item.quantity || 0),
    0
  );

  const updateItemQty = (idx: number, qty: number) => {
    setEditedItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, quantity: Math.max(1, Math.floor(qty || 1)) } : it))
    );
  };

  const removeItem = (idx: number) => {
    setEditedItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const addPickedItem = (item: PickerCartItem) => {
    setEditedItems((prev) => {
      // merge if same variant already in cart
      const key = item.variantId || `${item.title}__${item.variantTitle}`;
      const idx = prev.findIndex((p) => {
        const pk = (p as unknown as { variantId?: string }).variantId || `${p.title}__${p.variantTitle}`;
        return pk === key;
      });
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + item.quantity };
        return copy;
      }
      return [...prev, item as unknown as CartItemData];
    });
  };

  const handleUpdateOrder = async () => {
    if (!selectedOrder) return;
    if (editedItems.length === 0) {
      toast.error("O pedido precisa ter ao menos 1 item");
      return;
    }
    setSaving(true);
    try {
      const newTotal = editedItems.reduce(
        (sum, item) => sum + parseFloat(item.price || "0") * (item.quantity || 0),
        0
      ) + (selectedOrder.shipping_cost || 0);
      const { error } = await wholesaleApi.update(selectedOrder.id, {
          status: newStatus,
          admin_notes: adminNotes.trim() || null,
          cart_items: editedItems as never,
          total_amount: newTotal,
        });

      if (error) throw error;
      toast.success("Solicitação atualizada!");
      setSelectedOrder(null);
      fetchOrders();
    } catch (error) {
      console.error("Error updating order:", error);
      toast.error("Erro ao atualizar solicitação");
    } finally {
      setSaving(false);
    }
  };

  const formatPrice = (amount: number, currency = "BRL") => {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(amount);
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-4">
          <CardTitle className="flex items-center gap-2">
            <Package className="w-5 h-5" />
            Solicitações Atacado
          </CardTitle>
          <div className="flex items-center gap-2">
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="pendente">Pendentes</SelectItem>
                <SelectItem value="em_contato">Em Contato</SelectItem>
                <SelectItem value="finalizado">Finalizados</SelectItem>
                <SelectItem value="cancelado">Cancelados</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" onClick={fetchOrders} disabled={loading}>
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Package className="w-12 h-12 mx-auto mb-3 opacity-40" />
            <p>Nenhuma solicitação encontrada</p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div key={order.id} className="flex items-center justify-between p-4 bg-secondary/30 rounded-xl border border-border/50 hover:border-border transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-muted-foreground">#{order.order_number || "—"}</span>
                    <span className="font-medium">{order.customer_name}</span>
                    <Badge className={statusColors[order.status] || ""}>
                      {statusLabels[order.status] || order.status}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    {<EmailLink email={order.customer_email} />} • {order.customer_whatsapp}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(order.created_at)} • {(order.cart_items as CartItemData[]).length} itens • {formatPrice(order.total_amount, order.currency_code)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => handleOpenOrder(order)}>
                    <Eye className="w-4 h-4 mr-1" /> Ver
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    title="Guia de Solicitação de Pedido (PDF)"
                    onClick={() => downloadOrderGuidePdf(order as never)}
                  >
                    <FileText className="w-4 h-4 mr-1" /> Gerar Guia
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    title="Controle de Estoque (PDF)"
                    onClick={() => downloadOrderStockPdf(order as never)}
                  >
                    <ClipboardCheck className="w-4 h-4 mr-1" /> Gerar Estoque
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      {/* Order detail dialog */}
      <Dialog open={!!selectedOrder} onOpenChange={(open) => !open && setSelectedOrder(null)}>
        <DialogContent
          className="w-[calc(100vw-24px)]
          max-w-[720px] h-[94dvh] max-h-[96dvh]
          flex flex-col gap-0 p-0 overflow-hidden"
        >
          <DialogHeader className="shrink-0 px-4 sm:px-5 pt-4 pb-3 border-b text-left">
            <DialogTitle>
              Detalhes da Solicitação
              {selectedOrder?.order_number && (
                <span className="ml-2 text-sm font-mono text-muted-foreground">#{selectedOrder.order_number}</span>
              )}
            </DialogTitle>
          </DialogHeader>
          {selectedOrder && (
            <>
            <div className="shrink-0 px-3 sm:px-5 py-2 border-b bg-background">

              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">

                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">
                    {selectedOrder.customer_name}
                  </p>

                  <p className="text-xs text-muted-foreground">
                    {formatDate(selectedOrder.created_at)}
                  </p>
                </div>

                <Badge
                  className={
                    statusColors[selectedOrder.status]||
                    "bg-secondary text-foreground"
                  }
                >
                  {statusLabels[selectedOrder.status]||
                   selectedOrder.status}
                </Badge>

              </div>

              <nav
                aria-label="Seções da solicitação"
                className="grid grid-cols-3 sm:grid-cols-5 gap-1.5"
              >

                {([
                  ["customer","Cliente",UserRound],
                  ["products","Produtos",Package],
                  ["stock","Estoque",ClipboardCheck],
                  ["tracking","Rastreio",Truck],
                  ["management","Gestão",Settings2]
                ] as const).map(([id,label,Icon])=>(

                  <button
                    type="button"
                    key={id}
                    aria-pressed={detailTab===id}
                    onClick={()=>setDetailTab(id)}
                    className={
                      "flex items-center justify-center "+
                      "gap-1.5 rounded-md px-2 py-2 "+
                      "text-xs font-medium transition-colors "+
                      (detailTab===id
                        ?"bg-black text-white"
                        :"bg-muted/50 text-foreground hover:bg-muted")
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0"/>
                    {label}
                  </button>

                ))}

              </nav>

            </div>

            <div
              key={"body-"+selectedOrder.id}
              className="min-h-0 flex-1 overflow-y-auto
              overscroll-contain px-3 sm:px-5 py-4"
            >

              <section
                hidden={detailTab!=="customer"}
                className={detailTab==="customer"
                  ?"space-y-4"
                  :"hidden"}
              >
                <div className="pb-3 border-b">
                  <h3 className="text-lg font-semibold">
                    Dados da cliente
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Informações cadastradas na solicitação.
                  </p>
                </div>

                {/* Customer info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border bg-muted/10 p-4">
                <div>
                  <p className="text-sm text-muted-foreground">Nome</p>
                  <p className="font-medium">{selectedOrder.customer_name}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">WhatsApp</p>
                  <p className="font-medium">{selectedOrder.customer_whatsapp}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">E-mail</p>
                  <p className="font-medium">{<EmailLink email={selectedOrder.customer_email} />}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Data</p>
                  <p className="font-medium">{formatDate(selectedOrder.created_at)}</p>
                </div>
              </div>

              </section>

              <section
                hidden={detailTab!=="products"}
                className={detailTab==="products"
                  ?"space-y-4"
                  :"hidden"}
              >
                <div className="pb-3 border-b">
                  <h3 className="text-lg font-semibold">
                    Produtos do pedido
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Gerencie os itens e as quantidades solicitadas.
                  </p>
                </div>

                {/* Cart items */}
              <div>
                <h4 className="text-sm font-medium mb-3">Adicionar ou editar itens</h4>
                <div className="mb-3">
                  <WholesaleOrderProductPicker onAdd={addPickedItem} />
                </div>
                <div className="space-y-2">
                  {editedItems.map((item, i) => (
                    <div key={i} className="flex gap-3 p-3 bg-secondary/30 rounded-lg border border-border/50">
                      {item.imageUrl && (
                        <img src={item.imageUrl} alt={item.title} className="w-12 h-12 object-cover rounded" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm">{item.title}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {item.selectedOptions?.map(o => o.value).join(" • ")} • {formatPrice(parseFloat(item.price), item.currencyCode)} un.
                        </p>
                        <div className="flex items-center gap-1 mt-2">
                          <Button type="button" variant="outline" size="icon" className="h-7 w-7" onClick={() => updateItemQty(i, item.quantity - 1)}>
                            <Minus className="w-3 h-3" />
                          </Button>
                          <Input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) => updateItemQty(i, parseInt(e.target.value, 10))}
                            className="h-7 w-16 text-center"
                          />
                          <Button type="button" variant="outline" size="icon" className="h-7 w-7" onClick={() => updateItemQty(i, item.quantity + 1)}>
                            <Plus className="w-3 h-3" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive ml-1" onClick={() => removeItem(i)}>
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                      <p className="font-semibold text-sm">
                        {formatPrice(parseFloat(item.price) * item.quantity, item.currencyCode)}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 pt-3 border-t space-y-1">
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>Subtotal</span>
                    <span>{formatPrice(editedTotal, selectedOrder.currency_code)}</span>
                  </div>
                  {!!selectedOrder.shipping_cost && (
                    <div className="flex justify-between text-sm text-muted-foreground">
                      <span>Frete</span>
                      <span>{formatPrice(selectedOrder.shipping_cost, selectedOrder.currency_code)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center pt-2">
                    <span className="font-semibold">Total</span>
                    <span className="text-xl font-bold text-primary">
                      {formatPrice(editedTotal + (selectedOrder.shipping_cost || 0), selectedOrder.currency_code)}
                    </span>
                  </div>
                </div>
              </div>

              </section>

              <section
                hidden={detailTab!=="stock"}
                className={detailTab==="stock"
                  ?"space-y-4"
                  :"hidden"}
              >
                <div className="pb-3 border-b">
                  <h3 className="text-lg font-semibold">
                    Disponibilidade de estoque
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Informe a disponibilidade dos produtos para a cliente.
                  </p>
                </div>

                {/* WHOLESALE_STOCK_PANEL_V1 */}

              <WholesaleStockReview
                key={selectedOrder.id}
                orderId={selectedOrder.id}
                hasUnsavedItems={
                  JSON.stringify(editedItems)!==
                  JSON.stringify(selectedOrder.cart_items)
                }
              />

              </section>

              <section
                hidden={detailTab!=="tracking"}
                className={detailTab==="tracking"
                  ?"space-y-4"
                  :"hidden"}
              >
                <div className="pb-3 border-b">
                  <h3 className="text-lg font-semibold">
                    Rastreamento da entrega
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Cadastre o código e o link da transportadora.
                  </p>
                </div>

                                <WholesaleTracking
                  key={"tracking-"+selectedOrder.id}
                  orderId={selectedOrder.id}
                />

              </section>

              <section
                hidden={detailTab!=="management"}
                className={detailTab==="management"
                  ?"space-y-4"
                  :"hidden"}
              >
                <div className="pb-3 border-b">
                  <h3 className="text-lg font-semibold">
                    Gerenciamento da solicitação
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Atualize o status e as observações internas.
                  </p>
                </div>

                {/* Status + notes */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Status</label>
                  <Select value={newStatus} onValueChange={setNewStatus}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pendente">Pendente</SelectItem>
                      <SelectItem value="em_contato">Em Contato</SelectItem>
                      <SelectItem value="finalizado">Finalizado</SelectItem>
                      <SelectItem value="cancelado">Cancelado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>


                <div className="space-y-2">
                  <label className="text-sm font-medium">Observações</label>
                  <Textarea
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Anotações internas sobre esta solicitação..."
                    rows={3}
                  />
                </div>
                <Button onClick={handleUpdateOrder} disabled={saving} className="w-full">
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Salvar Alterações
                </Button>
              </div>

              </section>


            </div>

            <div className="shrink-0 border-t bg-background
              px-3 sm:px-5 py-2 space-y-2">

              {JSON.stringify(editedItems)!==
               JSON.stringify(selectedOrder.cart_items)&&
                <p className="text-xs text-amber-700">
                  Existem alterações nos produtos ainda não salvas.
                </p>
              }

                              <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => downloadOrderGuidePdf({ ...selectedOrder, cart_items: editedItems, total_amount: editedTotal + (selectedOrder.shipping_cost || 0) } as never)}>
                    <FileText className="w-4 h-4 mr-2" /> Gerar Guia
                  </Button>
                  <Button variant="outline" onClick={() => downloadOrderStockPdf({ ...selectedOrder, cart_items: editedItems, total_amount: editedTotal + (selectedOrder.shipping_cost || 0) } as never)}>
                    <ClipboardCheck className="w-4 h-4 mr-2" /> Gerar Estoque
                  </Button>
                </div>

              {detailTab==="products"&&
                <Button
                  onClick={handleUpdateOrder}
                  disabled={saving}
                  className="w-full"
                >
                  {saving&&
                    <Loader2 className="w-4 h-4 mr-2 animate-spin"/>
                  }

                  Salvar alterações do pedido

                </Button>
              }

            </div>

            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default WholesaleOrdersManager;
