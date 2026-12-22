export type User = {
  id: number;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  updatedAt: string;
};

export type AuthResponse = {
  token: string;
  user: User;
};

export type GallerySummary = {
  id: number;
  title: string;
  description: string;
  imageUrl: string;
  priceCents: number | null;
  isSold: boolean;
  isPublished: boolean;
  displayOrder: number;
};

export type GalleryItem = GallerySummary & {
  createdAt: string;
  updatedAt: string;
  images: GalleryImage[];
};

export type GalleryImage = {
  id: number;
  imageUrl: string;
  displayOrder: number;
};

export type GalleryDraft = {
  title: string;
  description: string;
  price: string;
};

export type Category = {
  id: number;
  name: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
};

export type OrderFile = {
  id: number;
  fileName: string;
  fileUrl: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
};

export type OrderComment = {
  id: number;
  authorRole: string;
  body: string;
  emailSentAt: string | null;
  emailError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OrderReview = {
  id: number;
  rating: number;
  body: string;
  discountAwarded: boolean;
  discountCode: string | null;
  createdAt: string;
  updatedAt: string;
};

export type QuoteItem = {
  id: number;
  label: string;
  amountCents: number;
  displayOrder: number;
};

export type Order = {
  orderKind: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  galleryItemId: number | null;
  categoryName: string;
  categoryId: number | null;
  customCategoryName: string | null;
  instructions: string;
  medium: string;
  size: string;
  status: string;
  quoteAmountCents: number | null;
  payableAmountCents: number | null;
  appliedReviewDiscountCents: number;
  shippingName: string | null;
  shippingLine1: string | null;
  shippingLine2: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  shippingPostalCode: string | null;
  shippingCountry: string | null;
  paymentPending: boolean;
  trackingLink: string | null;
  quoteItems: QuoteItem[];
  createdAt: string;
  updatedAt: string;
  viewerIsAdmin: boolean;
  files: OrderFile[];
  purchasedByAnotherBuyer: boolean;
  review: OrderReview | null;
  canLeaveReview: boolean;
  reviewDiscountEligible: boolean;
  reviewDiscountAvailable: boolean;
};

export type OrderSummary = {
  orderNumber: string;
  orderKind: string;
  customerName: string;
  customerEmail: string;
  categoryName: string;
  status: string;
  amountCents: number | null;
  canOpen: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PaginatedOrders = {
  items: OrderSummary[];
  page: number;
  pageSize: number;
  total: number;
};

export type AdminReview = {
  id: number;
  orderNumber: string;
  orderKind: string;
  customerEmail: string;
  rating: number;
  body: string;
  discountAwarded: boolean;
  discountCode: string | null;
  stripePromotionCodeId: string | null;
  discountRedeemedOrderNumber: string | null;
  discountRedeemedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PaginatedReviews = {
  items: AdminReview[];
  page: number;
  pageSize: number;
  total: number;
};

export type CommissionDraft = {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  categoryId: string;
  customCategoryName: string;
  instructions: string;
  medium: string;
  size: string;
  files: File[];
};

const apiBaseUrl = process.env.REACT_APP_API_BASE_URL ?? (process.env.NODE_ENV === "production" ? "/api" : "http://localhost:8000");

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${apiBaseUrl}${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail ?? "Request failed.");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function startGalleryCheckout(path: string) {
  let resumeToken: string | undefined;
  try {
    const key = `kc-checkout:${path}`;
    const token = sessionStorage.getItem(key) ?? crypto.randomUUID();
    sessionStorage.setItem(key, token);
    resumeToken = token;
  } catch {
    // Checkout is still available when the browser blocks session storage.
  }
  return request<{ url: string }>(path, { method: "POST", body: JSON.stringify({ resumeToken }) });
}

export const authApi = {
  login: (email: string, password: string) => request<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  validateToken: (token: string) => request<User>("/auth/validate-token", { method: "GET" }, token),
};

export const galleryApi = {
  listPublic: () => request<GallerySummary[]>("/gallery"),
  getCover: (itemId: number) => request<GallerySummary>(`/gallery/${itemId}/cover`, { cache: "no-store" }),
  getItem: (itemId: number, token?: string) => request<GalleryItem>(`${token ? "/admin" : ""}/gallery/${itemId}`, { cache: "no-store" }, token),
  listAdmin: (token: string) => request<GallerySummary[]>("/admin/gallery", { method: "GET" }, token),
  setPublished: (token: string, itemId: number, published: boolean) => request<{ isPublished: boolean }>(`/admin/gallery/${itemId}/publication?is_published=${published}`, { method: "PATCH" }, token),
  create: (token: string, payload: GalleryDraft, files: File[] = []) => {
    const formData = new FormData();
    formData.append("title", payload.title);
    formData.append("description", payload.description);
    formData.append("price_amount", payload.price);
    files.forEach((file) => formData.append("files", file));
    return request<GalleryItem>("/admin/gallery", { method: "POST", body: formData }, token);
  },
  update: (token: string, itemId: number, payload: GalleryDraft, files: File[] = [], existingImageIds: number[] = []) => {
    const formData = new FormData();
    formData.append("title", payload.title);
    formData.append("description", payload.description);
    formData.append("price_amount", payload.price);
    existingImageIds.forEach((imageId) => formData.append("existing_image_ids", String(imageId)));
    files.forEach((file) => formData.append("files", file));
    return request<GalleryItem>(`/admin/gallery/${itemId}`, { method: "PATCH", body: formData }, token);
  },
  reorder: (token: string, orderedIds: number[]) => request<{ status: string }>("/admin/gallery/reorder", { method: "POST", body: JSON.stringify({ orderedIds }) }, token),
  createCheckout: (itemId: number) => startGalleryCheckout(`/gallery/${itemId}/checkout`),
  createInquiry: (itemId: number, customerEmail: string, body: string) => request<Pick<Order, "orderNumber">>(`/gallery/${itemId}/inquiries`, { method: "POST", body: JSON.stringify({ customerEmail, body }) }),
};

export const categoryApi = {
  listPublic: () => request<Category[]>("/commission-categories"),
  listAdmin: (token: string) => request<Category[]>("/admin/commission-categories", { method: "GET" }, token),
  create: (token: string, name: string) => request<Category>("/admin/commission-categories", { method: "POST", body: JSON.stringify({ name }) }, token),
  update: (token: string, categoryId: number, name: string, isArchived: boolean) => request<Category>(`/admin/commission-categories/${categoryId}`, { method: "PATCH", body: JSON.stringify({ name, isArchived }) }, token),
};

export const commentPageSize = 30;

export const orderApi = {
  submit: (draft: CommissionDraft) => {
    const formData = new FormData();
    formData.append("customer_name", draft.customerName);
    formData.append("customer_email", draft.customerEmail);
    formData.append("customer_phone", draft.customerPhone);
    if (draft.categoryId && draft.categoryId !== "custom") {
      formData.append("category_id", draft.categoryId);
    }
    formData.append("custom_category_name", draft.customCategoryName);
    formData.append("instructions", draft.instructions);
    formData.append("medium", draft.medium.trim());
    formData.append("size", draft.size);
    draft.files.forEach((file) => formData.append("files", file));
    return request<Pick<Order, "orderNumber">>("/commissions", { method: "POST", body: formData });
  },
  get: (orderNumber: string, token?: string) => request<Order>(`/orders/${orderNumber}`, { method: "GET" }, token),
  getImage: (orderNumber: string, fileId: number) => request<OrderFile>(`/orders/${orderNumber}/images/${fileId}`, { cache: "no-store" }),
  addImage: (orderNumber: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<OrderFile>(`/orders/${orderNumber}/images`, { method: "POST", body: formData });
  },
  listComments: (orderNumber: string, beforeId?: number, ids?: number[]) => {
    const params = new URLSearchParams({ limit: String(ids?.length || commentPageSize + 1) });
    if (beforeId) params.set("before_id", String(beforeId));
    ids?.forEach((id) => params.append("ids", String(id)));
    return request<OrderComment[]>(`/orders/${orderNumber}/comments?${params}`, { cache: "no-store" });
  },
  createComment: (orderNumber: string, body: string, token?: string) => request<OrderComment>(`/orders/${orderNumber}/comments`, { method: "POST", body: JSON.stringify({ body }) }, token),
  updateComment: (orderNumber: string, commentId: number, body: string, token?: string) => request<OrderComment>(`/orders/${orderNumber}/comments/${commentId}`, { method: "PATCH", body: JSON.stringify({ body }) }, token),
  deleteComment: (orderNumber: string, commentId: number, token?: string) => request<{ status: string }>(`/orders/${orderNumber}/comments/${commentId}`, { method: "DELETE" }, token),
  createCheckout: (orderNumber: string) => request<{ url: string }>(`/orders/${orderNumber}/checkout`, { method: "POST" }),
  createGalleryInquiryCheckout: (orderNumber: string) => startGalleryCheckout(`/gallery-inquiries/${orderNumber}/checkout`),
  confirmCheckout: (orderNumber: string, checkoutSessionId: string) => request<Order>(`/orders/${orderNumber}/confirm-payment`, { method: "POST", body: JSON.stringify({ checkoutSessionId }) }),
  submitReview: (orderNumber: string, rating: number, body: string) => request<OrderReview>(`/orders/${orderNumber}/review`, { method: "POST", body: JSON.stringify({ rating, body }) }),
  listAdmin: (token: string, page: number, pageSize: number) => request<PaginatedOrders>(`/admin/orders?page=${page}&page_size=${pageSize}`, { method: "GET" }, token),
  setQuote: (token: string, orderNumber: string, items: { label: string; amount: string }[]) => request<Pick<Order, "status" | "quoteAmountCents" | "payableAmountCents" | "quoteItems" | "updatedAt">>(`/admin/orders/${orderNumber}/quote`, { method: "POST", body: JSON.stringify({ items }) }, token),
  updateStatus: (token: string, orderNumber: string, status: string, trackingLink?: string) => request<Pick<Order, "status" | "trackingLink" | "updatedAt">>(`/admin/orders/${orderNumber}/status`, { method: "POST", body: JSON.stringify({ status, trackingLink }) }, token),
};

export const reviewApi = {
  listAdmin: (token: string, page: number) => request<PaginatedReviews>(`/admin/reviews?page=${page}&page_size=10`, { method: "GET" }, token),
};
