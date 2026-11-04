// Mirrors backend/passwords.py, which has the final say (it also refuses common words,
// runs like "12345..." and the username). Here it only helps people pick one that passes.
export const MIN_PASSWORD_LENGTH = 15

export const PASSWORD_RULE =
    `At least ${MIN_PASSWORD_LENGTH} characters. A short phrase is easiest, like four words with spaces. Not the username or common words.`
