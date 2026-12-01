import { Injectable, signal } from "@angular/core";
import { getLocalDate } from "../../../core/locale/local-date-utils";
import { Currency } from "../model/currency.model";
import { DocumentDraft } from "../model/document-draft.model";
import { DocumentType } from "../model/document-type.model";

@Injectable({
  providedIn: 'root'
})
export class DocumentRepositoryService {
  /** Internal signal holding the draft document */
  private readonly _draft = signal<DocumentDraft | null>(null);
  private readonly _draftDocumentReady = signal(false);

   /** Public read-only access to the draft */
  readonly draft = this._draft.asReadonly();

  /**
   * Initialize a new empty document draft.
   * This should be called when user starts "New Document".
   */
  initDocument(base: Partial<DocumentDraft>) {
    const document: DocumentDraft = {
      documentDate: base.documentDate ?? getLocalDate(),
      documentType: base.documentType ?? DocumentType.BILL,
      documentName: base.documentName ?? '',
      documentComment: base.documentComment ?? '',
      invoiceNumber: base.invoiceNumber ?? '',

      account: base.account ?? null,
      counterparty: base.counterparty ?? null,

      paymentMethod: base.paymentMethod ?? null,
      currencyCode: base.currencyCode ?? Currency.PLN,
      exchangeRate: base.exchangeRate ?? 1,

      documentItems: base.documentItems ?? [],
    }
    this._draft.set(document);
    this._draftDocumentReady.set(false);
  }
  
  /**
   * Update top-level document fields.
   * Does NOT allow replacing entire document.
   */
  updateDraft(patch: Partial<DocumentDraft>) {
    const current = this._draft();
    if (!current) return;

    this._draft.set({
      ...current,
      ...patch
    });
  }

  /**
   * Clear the draft document (e.g. after submit or cancel).
   */
  reset() {
    this._draft.set(null);
    this._draftDocumentReady.set(false);
  }

  prepareDraftDocument(document: DocumentDraft) {
    this._draft.set(document);
    this._draftDocumentReady.set(true);
  }

  consumePreparedDraft(): boolean {
    const requested = this._draftDocumentReady();
    this._draftDocumentReady.set(false);
    return requested;
  }
}