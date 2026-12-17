export function shouldResetKycStatusAfterDocumentUpload(documentType, applicationStatus) {
  return documentType !== 'LOAN_SUPPORT'
    && !['VERIFIED', 'RESUBMISSION_REQUIRED'].includes(applicationStatus)
}
