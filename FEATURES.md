# Gitos — funcionalidades de GitKraken y su equivalente

Estado: ✅ hecho · 🟡 parcial · ⬜ pendiente. Columna «Motor»: dónde corre en cada plataforma
(Desktop = Electron + git del sistema; Móvil = Capacitor + isomorphic-git).

## 1. Repositorios
| GitKraken | Gitos | Pantalla del diseño |
|---|---|---|
| Abrir repo local | Abrir carpeta (desktop) / repos guardados en el dispositivo (móvil) | Repos |
| Clonar (HTTPS/SSH) desde URL o desde la cuenta de GitHub/Bitbucket | Clonar desde URL o lista de repos del proveedor | Onboarding, Repos |
| Init repo | Crear repo local + crear repo remoto en GitHub/Bitbucket y enlazar | Repos |
| Pestañas de repos / cambio rápido | Selector ⌘P y barra lateral | Repos |
| Workspaces multi-repo | Workspace: estado de todos los repos, fetch/pull/push en lote | Workspace, PushLote |

## 2. Grafo e historial
| GitKraken | Gitos |
|---|---|
| Grafo de commits con carriles y colores | Grafo SVG con carriles, refs, tags, HEAD |
| Filtros (ramas, autor, búsqueda) | Todas / solo main / con tarea / mis commits + búsqueda |
| Detalle del commit (archivos, diff, autor, coautores) | Panel derecho + diff por archivo |
| Cherry-pick, revert, reset (soft/mixed/hard), crear rama/tag desde commit | Acciones del commit |
| Drag & drop de rama sobre rama (merge/rebase) | Menú «Integrar en…» |
| Undo/redo | Deshacer última acción vía reflog |

## 3. Cambios y commit
| Stage/unstage archivo, hunk y línea | Archivo y hunk (desktop); archivo (móvil) |
| Mensaje con resumen/descripción, amend | ✅ |
| Detección de secretos antes del commit | Escaneo de patrones (claves AWS, tokens GH, llaves privadas) |
| Descartar cambios | ✅ |
| Firma GPG/SSH | Usa la config de git del sistema (desktop) |

## 4. Ramas, remotos, tags
| Crear/renombrar/borrar ramas locales y remotas, checkout, tracking | ✅ |
| Ahead/behind vs upstream y vs main | ✅ |
| Fetch, pull (merge/rebase/ff-only), push, force-push con lease | ✅ |
| Remotos: agregar/quitar/editar | ✅ |
| Tags: crear/borrar/push, releases | Tags + releases de GitHub |

## 5. Merge, rebase y conflictos
| Merge y rebase | ✅ |
| Rebase interactivo (pick/squash/fixup/reword/drop, reordenar) | Desktop |
| Editor de conflictos (ours/theirs/manual) | Ours/theirs/edición manual |
| Stash: guardar/aplicar/pop/borrar | ✅ |
| Reflog y recuperación | Desktop |

## 6. Archivos
| Historial de un archivo y blame | Desktop |
| Comparar ramas/commits | Diff entre dos refs |
| Editor de archivos integrado | Editor simple + terminal (desktop) |

## 7. Integraciones de hosting
| GitHub: repos, crear repo, PRs, revisiones, checks, issues, releases | ✅ API REST |
| Bitbucket Cloud: repos, crear repo, PRs, aprobar, merge, issues | ✅ API 2.0 |
| GitLab | ⬜ (estructura lista para agregarlo) |
| Autenticación | Token personal (GitHub) y API token o app password (Bitbucket), guardados solo en el equipo: Keychain/DPAPI (escritorio), Keychain (iOS), Keystore AES-GCM (Android). Device flow de GitHub: ⬜ (requiere registrar una OAuth App propia) |

## 8. Pull requests
| Listar PRs (míos, para revisar, todos) | ✅ |
| Crear PR (base/compare, título, cuerpo, borrador, revisores) | ✅ |
| Ver PR: archivos, diff, comentarios, revisiones, checks, timeline | ✅ |
| Aprobar / pedir cambios / comentar / merge (merge, squash, rebase) / cerrar | ✅ |
| Timeline de PRs | Vista timeline por repo |

## 9. Boards / Issues (GitKraken Boards + Timelines)
| Tableros kanban con columnas | Backend Rails: columnas ligadas a estados de git |
| Tarjetas: tipo, prioridad, asignado, etiquetas, estimación, subtareas, comentarios, @menciones | ✅ |
| Sprints, backlog, lista | ✅ |
| Timelines (Gantt) | ✅ |
| Calendario | ✅ |
| Automatizaciones (mover la tarjeta al abrir/mergear PR) | Reglas + eventos de git |
| Issues de GitHub/Bitbucket | Ver y crear desde la app |

## 10. Organización y seguridad
| Organizaciones, equipos, roles | owner/admin/maintainer/developer/viewer |
| Auditoría | Registro de actividad de la organización |
| Perfiles (varias identidades de git) | Nombre/email de git por repo (Ajustes → Perfil de git) |
| Llaves SSH/GPG | Usa las del sistema (desktop) |
| Notificaciones | Asignaciones y menciones |

## 11. Productividad
| Paleta de comandos ⌘K | ✅ |
| Terminal integrada | Desktop |
| Tema claro/oscuro | ✅ |
| Atajos de teclado | ✅ |

## 12. Móvil
| Enlaces «Abrir en Gitos» | `gitos://clone?url=…`, `gitos://card/RKM-12`, `gitos://prs/42` (iOS y Android); nunca ejecutan acciones solos |
| Git sin CORS | Plugin nativo GitosHttp (Swift/Java) para el smart-HTTP de git |

## Verificado el 2026-12-02
- Navegador (motor CLI vía bridge): abrir carpeta, grafo con merge/ramas/tags/tareas, stage, commit bloqueado por secreto (clave AWS), commit + push a remoto, merge de rama.
- Backend Rails: login, tablero por sprint, mover tarjeta → ofrece rama → crea `fix/rkm-3-…` → evento `branch_created` vincula la rama a la tarjeta; detalle con código vinculado y actividad.
- GitHub (lectura, con cuenta real): usuario, repos, owners, PRs, archivos, commits, reviews, timeline, checks, issues.
- Electron empaquetado (macOS arm64): UI desde file://, git por IPC, secretos con safeStorage. Instalador Windows (NSIS x64) generado.
- iOS Simulator (iPhone 17 Pro): app Capacitor, enlace gitos://clone, clon real desde GitHub con isomorphic-git + plugin nativo, historial.
- Pendiente de probar con escritura en GitHub (crear repo, PR, review, merge) y Bitbucket (sin credenciales).

## Fuera de alcance (por ahora)
- Funciones de IA del diseño (resúmenes, resolver conflictos con IA): la UI deja el lugar, sin proveedor conectado.
- Despliegues/pipelines y métricas DORA: dependen de cada CI; se muestran los checks de GitHub.
- LFS, submódulos y worktrees en móvil.
