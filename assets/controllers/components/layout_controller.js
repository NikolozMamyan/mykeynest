import { Controller } from "@hotwired/stimulus"
import { findSiteIcons } from "../../lib/site_icons.js"

const CREDENTIAL_COUNT_TTL = 120000

export default class extends Controller {
  static targets = ["sidebar", "backdrop", "passLength", "mobileMenuButton", "plan", "nav", "pill"]
  static values = { userId: Number }

  connect() {
    this.handleBeforeVisit = this.closeSidebar.bind(this)
    this.handleTurboLoad = this.handleTurboLoad.bind(this)
    this.handleNavigationClick = this.handleNavigationClick.bind(this)
    this.handleScroll = this.handleScroll.bind(this)
    this.movePill = this.movePill.bind(this)
    document.addEventListener("keydown", this.handleEscape)
    document.addEventListener("turbo:before-visit", this.handleBeforeVisit)
    document.addEventListener("turbo:load", this.handleTurboLoad)
    document.addEventListener("turbo:render", this.refreshMenu)
    window.addEventListener("scroll", this.handleScroll, { passive: true })
    window.addEventListener("resize", this.movePill)
    this.element.addEventListener("click", this.handleNavigationClick, true)
    this.element.addEventListener("pointermove", this.lightPanel, { passive: true })
    this.syncSidebarState(false)
    this.handleScroll()
    this.refreshMenu()
    this.moveLight()
    findSiteIcons()
  }

  disconnect() {
    document.removeEventListener("keydown", this.handleEscape)
    document.removeEventListener("turbo:before-visit", this.handleBeforeVisit)
    document.removeEventListener("turbo:load", this.handleTurboLoad)
    document.removeEventListener("turbo:render", this.refreshMenu)
    window.removeEventListener("scroll", this.handleScroll)
    window.removeEventListener("resize", this.movePill)
    this.element.removeEventListener("click", this.handleNavigationClick, true)
    this.syncSidebarState(false)
  }

  // During a visit, Turbo puts the menu back in the page just after this controller is connected.
  refreshMenu = () => {
    this.updateNavigationState()
    this.loadCredentialCount()
  }

  toggleSidebar() {
    if (!this.hasSidebarTarget || !this.hasBackdropTarget) return
    this.syncSidebarState(!this.sidebarTarget.classList.contains("open"))
  }

  closeSidebar() {
    this.syncSidebarState(false)
  }

  handleEscape = (event) => {
    if (this.hasSidebarTarget && event.key === "Escape" && this.sidebarTarget.classList.contains("open")) {
      this.closeSidebar()
    }
  }

  handleTurboLoad(event) {
    if (!event.detail?.timing?.visitStart) return

    // Not a full load: say where we are, and leave the keyboard at the start of the new content.
    document.getElementById("app-announcer").textContent = document.title
    if (document.activeElement === document.body) document.getElementById("main-content")?.focus({ preventScroll: true })
  }

  handleScroll() {
    document.documentElement.classList.toggle("is-scrolled", window.scrollY > 6)
  }

  // The dark panels are lit where the pointer is.
  lightPanel(event) {
    const panel = event.target.closest?.(".mk-forest")
    if (!panel) return
    const box = panel.getBoundingClientRect()
    panel.style.setProperty("--x", `${event.clientX - box.left}px`)
    panel.style.setProperty("--y", `${event.clientY - box.top}px`)
  }

  // The lamps keep their old place while the page is swapped, then glide to the new one.
  moveLight() {
    const light = document.getElementById("app-ambient")
    if (!light) return
    const scene = document.body.dataset.scene
    if (!light.dataset.scene) light.dataset.scene = scene
    else this.afterDrawing(() => { light.dataset.scene = scene })
  }

  handleNavigationClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

    const link = event.target.closest("#user-sidebar a.nav-item, #mobile-bottom-navigation a.mobile-bottom-nav__item")
    if (!link || link.target === "_blank" || link.origin !== window.location.origin) return

    this.updateNavigationState(new URL(link.href).pathname)
  }

  syncSidebarState(isOpen) {
    if (!this.hasSidebarTarget || !this.hasBackdropTarget) return

    const wasOpen = this.sidebarTarget.classList.contains("open")
    this.sidebarTarget.classList.toggle("open", isOpen)
    this.backdropTarget.classList.toggle("active", isOpen)
    if (this.hasMobileMenuButtonTarget) {
      this.mobileMenuButtonTarget.setAttribute("aria-expanded", isOpen ? "true" : "false")
    }
    document.documentElement.classList.toggle("is-sidebar-open", isOpen)
    document.body.classList.toggle("is-sidebar-open", isOpen)
    if (isOpen && !wasOpen) this.sidebarTarget.querySelector(".sidebar-close")?.focus()
    if (!isOpen && wasOpen && this.hasMobileMenuButtonTarget) this.mobileMenuButtonTarget.focus({ preventScroll: true })
  }

  async loadCredentialCount() {
    if (!this.hasPassLengthTarget) return

    const countFromPage = document.querySelector("[data-own-credential-count]")
    if (countFromPage) {
      this.storeCredentialCount(countFromPage.dataset.ownCredentialCount)
      return
    }

    const cached = this.readCredentialCount()
    if (cached) {
      this.updateCredentialCount(cached.count)
      if (Date.now() - cached.updatedAt < CREDENTIAL_COUNT_TTL) return
    }

    try {
      const response = await fetch("/api/credentials/length", {
        credentials: "include",
        headers: { Accept: "application/json" },
      })
      if (!response.ok) throw new Error("Network error")

      const data = await response.json()
      this.storeCredentialCount(data.count ?? 0)
    } catch (error) {
      console.error("Credential count could not be refreshed:", error)
    }
  }

  updateCredentialCount(value) {
    const count = Math.max(0, Number.parseInt(value, 10) || 0)
    this.passLengthTargets.forEach((target) => {
      target.textContent = String(count)
    })
    this.planTargets.forEach((plan) => {
      plan.querySelector("[data-plan-used]").textContent = String(count)
      plan.querySelector("progress").value = count
      plan.hidden = false
    })
  }

  storeCredentialCount(value) {
    const count = Math.max(0, Number.parseInt(value, 10) || 0)
    this.updateCredentialCount(count)
    try {
      sessionStorage.setItem(this.credentialCountCacheKey(), JSON.stringify({ count, updatedAt: Date.now() }))
    } catch {}
  }

  readCredentialCount() {
    try {
      const cached = JSON.parse(sessionStorage.getItem(this.credentialCountCacheKey()) || "null")
      return cached && Number.isFinite(Number(cached.count)) ? cached : null
    } catch {
      return null
    }
  }

  credentialCountCacheKey() {
    return `mykeynest:credential-count:${this.userIdValue || "anonymous"}`
  }

  updateNavigationState(pathname = window.location.pathname) {
    const currentPath = this.normalizePath(pathname)

    // Each menu on its own: the bar of a phone has more precise entries, such as "Add".
    for (const menu of ["#user-sidebar a.nav-item:not([data-nav-locked])", "#mobile-bottom-navigation a.mobile-bottom-nav__item"]) {
      const links = this.element.querySelectorAll(menu)
      let bestMatch = ""

      links.forEach((link) => {
        this.navigationPaths(link).forEach((path) => {
          if (path && this.pathMatches(currentPath, path) && path.length > bestMatch.length) bestMatch = path
        })
      })

      links.forEach((link) => {
        const active = this.navigationPaths(link).includes(bestMatch)
        link.classList.toggle("active", active)
        if (active) link.setAttribute("aria-current", "page")
        else link.removeAttribute("aria-current")
      })
    }

    this.movePill()

    if (this.hasMobileMenuButtonTarget) {
      const mobileHasActiveLink = Boolean(this.element.querySelector("#mobile-bottom-navigation a.active"))
      this.mobileMenuButtonTarget.classList.toggle("active", !mobileHasActiveLink)
    }
  }

  movePill() {
    if (!this.hasPillTarget) return

    const active = this.navTarget.querySelector("a.nav-item.active")
    this.pillTarget.hidden = !active
    this.navTarget.classList.toggle("has-pill", Boolean(active))
    if (!active) return

    const place = () => {
      const box = active.getBoundingClientRect()
      const top = box.top - this.navTarget.getBoundingClientRect().top + this.navTarget.scrollTop
      this.pillTarget.style.setProperty("--pill-y", `${top}px`)
      this.pillTarget.style.setProperty("--pill-h", `${box.height}px`)
    }
    // The menu is put back in the new page: it must be drawn once at its old place to slide from there.
    if (this.pillTarget.classList.contains("is-ready")) this.afterDrawing(place)
    else place()
    this.afterDrawing(() => this.pillTarget.classList.add("is-ready"))
  }

  afterDrawing(callback) {
    requestAnimationFrame(() => requestAnimationFrame(callback))
  }

  linkPath(link) {
    try {
      return this.normalizePath(new URL(link.href, window.location.origin).pathname)
    } catch {
      return ""
    }
  }

  navigationPaths(link) {
    const configuredPaths = link.dataset.navigationPaths
    if (!configuredPaths) return [this.linkPath(link)]

    return configuredPaths.split(",").map((path) => this.normalizePath(path.trim())).filter(Boolean)
  }

  normalizePath(path) {
    const normalized = String(path || "/").replace(/\/+$/, "")
    return normalized || "/"
  }

  pathMatches(currentPath, linkPath) {
    return currentPath === linkPath || (linkPath !== "/" && currentPath.startsWith(`${linkPath}/`))
  }
}
