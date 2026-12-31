import { Controller } from '@hotwired/stimulus'

export default class extends Controller {
  static targets = ['email', 'company', 'password', 'result', 'accountType', 'companyField']
  static values = { locale: String }

  get messages() {
    return this.localeValue === 'en'
      ? { login: 'Signing in…', verify: 'Check your email to approve this sign-in.', loggedIn: 'Signed in. Redirecting…', loginError: 'Unable to sign in.', network: 'No connection. Check your network and try again.', badLogin: 'Wrong email or password. Check them and try again.', tooMany: 'Too many attempts. Wait a few minutes, then try again.', missing: 'Enter your email and password.', register: 'Creating your account…', registered: 'Account created. Redirecting…', registerError: 'Unable to create your account.' }
      : { login: 'Connexion en cours…', verify: 'Vérifiez votre e-mail pour valider cette connexion.', loggedIn: 'Connexion réussie. Redirection…', loginError: 'Connexion impossible.', network: 'Pas de connexion. Vérifiez votre réseau, puis réessayez.', badLogin: 'Adresse e-mail ou mot de passe incorrect. Vérifiez-les, puis réessayez.', tooMany: 'Trop de tentatives. Attendez quelques minutes, puis réessayez.', missing: 'Entrez votre adresse e-mail et votre mot de passe.', register: 'Création du compte en cours…', registered: 'Compte créé. Redirection…', registerError: 'Création du compte impossible.' }
  }

  // state: busy, error or open. The door shows it; the words are for screen readers, and for errors.
  showFeedback(message, state = 'busy') {
    const notice = document.createElement('p')
    notice.className = state === 'error' ? 'mk-note mk-note--bad' : 'mk-sr'
    notice.textContent = message
    this.resultTarget.replaceChildren(notice)
    this.element.dataset.state = state
  }

  // While the answer is on its way, the button turns and cannot be pressed twice.
  wait(form, waiting) {
    form.toggleAttribute('aria-busy', waiting)
    if (waiting) form.setAttribute('aria-busy', 'true')
    form.querySelector('button[type="submit"]').disabled = waiting
  }

  // The API answers these cases in English, for the extension and other clients.
  loginError(status, data) {
    return { 400: this.messages.missing, 401: this.messages.badLogin, 429: this.messages.tooMany }[status]
      || data.message || data.error || this.messages.loginError
  }

  connect() {
    this.changeAccountType()
  }

  changeAccountType() {
    if (!this.hasCompanyFieldTarget) return
    const professional = this.accountTypeTargets.some(input => input.checked && input.value === 'professional')
    this.companyFieldTarget.hidden = !professional
    this.companyTarget.disabled = !professional
    this.companyTarget.required = professional
  }

  google(event) {
    if (!this.validateCompany()) {
      event.preventDefault()
      return
    }
    const form = event.currentTarget
    form.elements.accountType.value = this.accountTypeTargets.find(input => input.checked)?.value || 'personal'
    form.elements.company.value = this.hasCompanyTarget && !this.companyTarget.disabled ? this.companyTarget.value.trim() : ''
  }

  validateCompany() {
    if (!this.hasCompanyTarget || this.companyTarget.disabled) return true
    this.companyTarget.value = this.companyTarget.value.trim()
    return this.companyTarget.reportValidity()
  }

  getNextUrl() {
    const params = new URLSearchParams(window.location.search)
    const next = params.get('next')

    if (!next) return null
    if (!next.startsWith('/')) return null
    if (next.startsWith('//')) return null
    if (/[\\\x00-\x20]/.test(next)) return null

    return next
  }

  async login(event) {
    event.preventDefault()

    const form = event.currentTarget
    this.wait(form, true)

    const email = this.emailTarget.value.trim()
    const password = this.passwordTarget.value

    this.showFeedback(this.messages.login)
    let leaving = false

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ email, password }),
        credentials: 'include'
      })

      const data = await response.json().catch(() => ({}))

      if (response.status === 202 && data.status === 'email_verification_required') {
        this.showFeedback(this.messages.verify)
        leaving = true
        window.location.href = '/app/security/pending-login'

        return
      }

      if (response.ok) {
        this.showFeedback(this.messages.loggedIn, 'open')

        leaving = true
        window.location.href = this.getNextUrl() || data.redirectUrl || '/app/credential'

        return
      }

      this.showFeedback(this.loginError(response.status, data), 'error')
      if (response.status === 401) this.passwordTarget.select()
    } catch (error) {
      console.error('Erreur login:', error)

      this.showFeedback(this.messages.network, 'error')
    } finally {
      this.wait(form, leaving)
    }
  }

  async register(event) {
    event.preventDefault()
    if (!this.validateCompany()) return

    const form = event.currentTarget
    this.wait(form, true)

    const company = this.companyTarget.disabled ? '' : this.companyTarget.value.trim()
    const accountType = this.accountTypeTargets.find(input => input.checked)?.value || 'personal'
    const email = this.emailTarget.value.trim()
    const password = this.passwordTarget.value

    this.showFeedback(this.messages.register)
    let leaving = false

    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ company, accountType, email, password }),
        credentials: 'include'
      })

      const data = await response.json().catch(() => ({}))

      if (response.ok) {
        this.showFeedback(this.messages.registered, 'open')

        leaving = true
        window.location.href = this.getNextUrl() || data.redirectUrl || '/app/credential'

        return
      }

      this.showFeedback(response.status === 429 ? this.messages.tooMany : data.error || this.messages.registerError, 'error')
    } catch (error) {
      console.error('Erreur register:', error)

      this.showFeedback(this.messages.network, 'error')
    } finally {
      this.wait(form, leaving)
    }
  }

  async logout(event) {
    event.preventDefault()
    this.clearInterfaceCache()

    try {
      const response = await fetch('/api/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      })

      if (!response.ok) {
        window.location.href = '/login'
        return
      }

      window.location.href = '/login'
    } catch (err) {
      console.error('Erreur reseau :', err)
    }
  }

  clearInterfaceCache() {
    try {
      Object.keys(sessionStorage)
        .filter((key) => key.startsWith('mykeynest:notifications:') || key.startsWith('mykeynest:credential-count:'))
        .forEach((key) => sessionStorage.removeItem(key))
    } catch {}
  }
}
