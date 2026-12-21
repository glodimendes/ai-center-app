export interface MailText {
  to: string
  subject: string
  body: string
}

export interface MailDraft extends MailText {
  id: string
  account: string
}

export type MailAction = 'send' | 'save'

export interface MailApproval extends MailDraft {
  action: MailAction
  ticket: string
}
