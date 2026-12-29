type UniqueError = {
  code?: string
  message: string
}

function errorText(error: UniqueError) {
  return error.message.toLowerCase()
}

export function isUniqueViolation(error: UniqueError | null | undefined) {
  return error?.code === "23505"
}

export function isNameTaken(error: UniqueError | null | undefined) {
  if (!error || !isUniqueViolation(error)) return false
  const text = errorText(error)
  return text.includes("companies_name_key") || text.includes("businesses_name_key")
}

export function uniqueCompanyMessage(error: UniqueError) {
  if (!isUniqueViolation(error)) return error.message
  const text = errorText(error)
  if (text.includes("registration")) return "That registration number already exists."
  return "That company name already exists."
}

export function uniqueBusinessMessage(error: UniqueError) {
  if (!isUniqueViolation(error)) return error.message
  if (isNameTaken(error) || !errorText(error).includes("slug")) {
    return "That business name already exists."
  }
  return error.message
}
