import { useState, useEffect, useCallback, MouseEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { Search, Heart, ShoppingBag, UserRound, Menu, X, ChevronDown, Headphones, Mail, RefreshCw, Repeat } from "lucide-react";
import logo from "@/assets/logo-avance.png";
import CartDrawer from "@/components/cart/CartDrawer";
import SearchModal from "@/components/search/SearchModal";
import { StoreType, useStoreContext } from "@/stores/storeContextStore";

const productCategories = [
  { name: "Shorts", slug: "shorts" },
  { name: "Bermudas", slug: "bermudas" },
  { name: "Leggings", slug: "leggings" },
  { name: "Tops", slug: "tops" },
  { name: "Blusas", slug: "blusas" },
  { name: "Conjuntos", slug: "conjuntos" },
];

interface HeaderProps {
  storeContext?: Exclude<StoreType, null>;
}

const Header = ({ storeContext }: HeaderProps) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [activeSubmenu, setActiveSubmenu] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();

  // AVANCE_HEADER_AVATAR_V1

  const [customerAvatar, setCustomerAvatar] =
    useState("");

  useEffect(() => {

    let cancelled = false;
    let requestVersion = 0;

    const refreshAvatar = async () => {

      const version = ++requestVersion;

      try {

        const response = await fetch(
          "/api/customer/session",
          {
            credentials: "same-origin",
            cache: "no-store"
          }
        );

        if (cancelled || version !== requestVersion)
          return;

        if (!response.ok) {
          setCustomerAvatar("");
          return;
        }

        setCustomerAvatar(
          "/api/customer/avatar?v=" + Date.now()
        );

      } catch {

        if (!cancelled && version === requestVersion)
          setCustomerAvatar("");

      }
    };

    const handleAccountChange = () => {
      setCustomerAvatar("");
      void refreshAvatar();
    };

    void refreshAvatar();

    window.addEventListener(
      "avance-customer-updated",
      handleAccountChange
    );

    window.addEventListener(
      "focus",
      refreshAvatar
    );

    return () => {

      cancelled = true;

      window.removeEventListener(
        "avance-customer-updated",
        handleAccountChange
      );

      window.removeEventListener(
        "focus",
        refreshAvatar
      );

    };

  }, [location.pathname]);

  const setStoreType = useStoreContext((s) => s.setStoreType);

  // Determine current store context
  const isAtacadoContext = storeContext
    ? storeContext === "atacado"
    : location.pathname.startsWith("/atacado");
  const currentStorePath = isAtacadoContext ? "/atacado" : "/varejo";
  const navLinks = [
    { name: "Início", href: currentStorePath },
    {
      name: "Produtos",
      href: "#",
      submenu: productCategories.map((category) => ({
        name: category.name,
        href: `${currentStorePath}/categoria/${category.slug}`,
      })),
    },
    { name: "Promoções", href: `${currentStorePath}/categoria/promocoes` },
    { name: "Rastreio", href: "/rastreio" },
  ];
  const otherStore = isAtacadoContext
    ? { label: "Ir ao Varejo", href: "/varejo", type: "varejo" as const }
    : { label: "Ir ao Atacado", href: "/atacado", type: "atacado" as const };

  const handleToggleMenu = useCallback(() => {
    if (mobileMenuOpen) {
      setIsClosing(true);
      setTimeout(() => {
        setMobileMenuOpen(false);
        setIsClosing(false);
      }, 200);
    } else {
      setMobileMenuOpen(true);
    }
  }, [mobileMenuOpen]);

  const handleCloseMenu = useCallback(() => {
    setIsClosing(true);
    setTimeout(() => {
      setMobileMenuOpen(false);
      setIsClosing(false);
    }, 200);
  }, []);

  return (
    <header className="avance-site-header bg-background sticky top-0 z-50 border-b border-border/50">
      <div className="container px-4 sm:px-6">
        <div className="avance-header-row flex items-center justify-between h-14 sm:h-16 lg:h-[72px]">
          {/* Logo */}
          <Link to="/" className="flex items-center flex-shrink-0 group/logo">
            <img src={logo} alt="Logotipo Avance Modas" className="w-[60px] h-[60px] object-contain transition-all duration-300 group-hover/logo:scale-105 group-hover/logo:brightness-110" />
          </Link>

          {/* Desktop Navigation - Centered */}
          <nav className="hidden xl:flex items-center justify-center flex-1 px-2 xl:px-5">
            <div className="flex items-center gap-3 xl:gap-5">
              {navLinks.map((link) => (
                <div
                  key={link.name}
                  className="relative group"
                  onMouseEnter={() => link.submenu && setActiveSubmenu(link.name)}
                  onMouseLeave={() => setActiveSubmenu(null)}
                >
                  {link.submenu ? (
                    <span
                      className="flex items-center gap-1 text-[11px] xl:text-xs font-semibold tracking-[0.15em] uppercase text-foreground hover:text-accent transition-colors py-2 cursor-pointer"
                    >
                      {link.name}
                      <ChevronDown className="w-3 h-3" />
                    </span>
                  ) : (
                    <Link
                      to={link.href}
                      className={`text-[11px] xl:text-xs font-semibold tracking-[0.15em] uppercase transition-colors py-2 ${
                        location.pathname === link.href ? 'text-accent' : 'text-foreground hover:text-accent'
                      }`}
                    >
                      {link.name}
                    </Link>
                  )}

                  {link.submenu && activeSubmenu === link.name && (
                    <div className="absolute top-full left-0 bg-background border border-border py-2 min-w-[180px] animate-slide-down shadow-lg z-50">
                      {link.submenu.map((sublink) => (
                        <Link
                          key={sublink.name}
                          to={sublink.href}
                          className={`block px-5 py-2.5 text-xs font-medium tracking-wide transition-colors ${
                            location.pathname === sublink.href
                              ? 'text-accent bg-secondary'
                              : 'text-foreground hover:text-accent hover:bg-secondary'
                          }`}
                        >
                          {sublink.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </nav>

          {/* Right Actions - Search bar + icons */}
          <div className="avance-header-actions flex items-center gap-2 sm:gap-3 flex-shrink-0">
            {/* Switch store (blinking) */}
            <Link
              to={otherStore.href}
              onClick={() => setStoreType(otherStore.type)}
               aria-label={otherStore.label}
              className="hidden xl:flex items-center gap-2 px-4 py-2 rounded-full font-bold text-xs tracking-wider uppercase bg-accent text-accent-foreground shadow-[0_0_0_0_hsl(var(--accent)/0.6)] animate-pulse-ring hover:animate-none hover:bg-accent/90 transition-colors"
            >
              <Repeat className="w-4 h-4" />
              {otherStore.label}
            </Link>

            {/* SAC Button (desktop) */}
            <Link
              to="/sac"
              className="hidden xl:flex items-center gap-2 px-5 py-2 border-2 border-primary rounded-full text-primary font-semibold text-xs tracking-wider uppercase hover:bg-primary hover:text-primary-foreground transition-all duration-300"
            >
              <Headphones className="w-4 h-4" />
              SAC
            </Link>

            {/* Contato Button (desktop) */}
            {/* Trocas Button (desktop) */}
            <a
              href="https://troque.avancemodas.com.br/trocas/"

              className="hidden xl:flex items-center gap-2 px-5 py-2 border-2 border-accent rounded-full text-accent font-semibold text-xs tracking-wider uppercase hover:bg-accent hover:text-accent-foreground transition-all duration-300"
            >
              <RefreshCw className="w-4 h-4" />
              Trocas
            </a>

            <button
              onClick={() => setSearchOpen(true)}
              className="hidden 2xl:flex items-center gap-2 px-4 py-2 border border-border rounded-full text-muted-foreground hover:border-foreground/30 transition-colors min-w-[180px] xl:min-w-[220px]"
            >
              <Search className="w-4 h-4 flex-shrink-0" />
              <span className="text-xs tracking-wide">O que você procura?</span>
            </button>

            {/* Search icon (mobile) */}
            <button
              onClick={() => setSearchOpen(true)}
              className="2xl:hidden p-2 hover:bg-secondary rounded-full transition-colors"
              aria-label="Buscar"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>

            {/* Switch store (apenas mobile; no desktop ja existe o botao principal) */}
            <Link
              to={otherStore.href}
              onClick={() => setStoreType(otherStore.type)}
               aria-label={otherStore.label}
              className="xl:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-full font-black text-[10px] tracking-wider uppercase bg-red-600 text-white animate-pulse-ring shadow-lg border-2 border-white"
            >
              <Repeat className="w-3.5 h-3.5" />
              {otherStore.label}
            </Link>

            <CartDrawer />
            <Link to="/meu-perfil" aria-label="Meu Perfil" title="Meu Perfil — conta, SAC e pedidos"
              className="relative p-2 hover:bg-secondary rounded-full transition-colors text-foreground">
              {customerAvatar ? (
                <img
                  src={customerAvatar}
                  alt="Meu Perfil"
                  className="w-5 h-5 rounded-full object-cover"
                  onError={() => setCustomerAvatar("")}
                />
              ) : (
                <UserRound className="w-5 h-5" />
              )}
            </Link>

            <SearchModal open={searchOpen} onOpenChange={setSearchOpen} />

            {/* Mobile Menu Button */}
            <button
              className="xl:hidden p-2 hover:bg-secondary rounded-full transition-colors active:scale-95"
              onClick={handleToggleMenu}
              aria-label="Menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <div
          className={`xl:hidden bg-background border-t border-border max-h-[calc(100vh-56px)] overflow-y-auto ${
            isClosing ? 'animate-slide-up' : 'animate-slide-down'
          }`}
        >
          <nav className="container px-4 sm:px-6 py-4 flex flex-col gap-1">
            {navLinks.map((link) => (
              <div key={link.name}>
                {link.submenu ? (
                  <span className="block text-xs font-semibold tracking-[0.15em] uppercase text-foreground py-2.5 border-b border-border/50">
                    {link.name}
                  </span>
                ) : (
                  <Link
                    to={link.href}
                    onClick={handleCloseMenu}
                    className={`block text-xs font-semibold tracking-[0.15em] uppercase transition-colors py-2.5 border-b border-border/50 active:bg-secondary/50 ${
                      location.pathname === link.href ? 'text-accent' : 'text-foreground hover:text-accent'
                    }`}
                  >
                    {link.name}
                  </Link>
                )}
                {link.submenu && (
                  <div className="pl-4 flex flex-col">
                    {link.submenu.map((sublink) => (
                      <Link
                        key={sublink.name}
                        to={sublink.href}
                        onClick={handleCloseMenu}
                        className={`text-xs font-medium transition-colors py-2 border-b border-border/30 active:bg-secondary/50 ${
                          location.pathname === sublink.href
                            ? 'text-accent'
                            : 'text-muted-foreground hover:text-accent'
                        }`}
                      >
                        {sublink.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            <Link to="/meu-perfil" onClick={handleCloseMenu} className="flex items-center gap-2 px-4 py-3 text-sm font-semibold border-t mt-2">
              <UserRound className="w-5 h-5"/> Meu Perfil · Conta, SAC e Pedidos
            </Link>
            {/* Mobile Action Buttons */}
            <div className="flex flex-col gap-2 mt-3 pt-3 border-t border-border">
              <Link
                to="/sac"
                onClick={handleCloseMenu}
                className="flex items-center gap-2 px-4 py-3 border-2 border-primary rounded-full text-primary font-semibold text-xs tracking-wider uppercase hover:bg-primary hover:text-primary-foreground transition-all duration-300"
              >
                <Headphones className="w-4 h-4" />
                SAC
              </Link>
              <a
                href="https://troque.avancemodas.com.br/trocas/"

                onClick={handleCloseMenu}
                className="flex items-center gap-2 px-4 py-3 border-2 border-accent rounded-full text-accent font-semibold text-xs tracking-wider uppercase hover:bg-accent hover:text-accent-foreground transition-all duration-300"
              >
                <RefreshCw className="w-4 h-4" />
                Trocas
              </a>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
};

export default Header;
