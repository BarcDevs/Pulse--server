# Clean Code (base rules, every code project)

The binding clean-code base rules for this project. `CORE_RULES.md` in this repo extends these sections with stack-specific How, Red flags and examples only, under a heading that names the base section; it never restates a base rule. On conflict the project file is more specific and wins only for its stack.

## SOLID (base rules, every code project)

Project `CORE_RULES.md` files extend this section with stack-specific How and Examples; they do not restate the base rules. On conflict the project file is more specific and wins only for its stack.

These rules are binding. Before writing or editing any unit (module, file, function, class, component, handler, controller, service, repository, adapter, middleware or util), check it against all five. A violation is a bug to fix now, not a note for later.

### S - Single Responsibility
- **Means:** a unit has ONE reason to change.
- **Rule:** if you describe a unit with "and", split it. Each layer does only its own job: the transport or UI layer (routes, handlers, controllers, components) translates input and output; services hold business rules; data access (repositories, models) only reads and writes; an adapter only talks to its one external system. A function works at one level of abstraction: one that validates, transforms and saves becomes three functions plus a thin one that calls them. Each cross-cutting piece (auth, validation, rate limit, error handling, logging) is its own unit.
- **Red flags:** a name with "And", "Manager", "Helper", "Handler" or "Utils" that does many things; a file that keeps growing; DB or ORM calls in the transport layer; transport objects (request, response, socket) inside a service; business rules in data access; a storage schema change or an API shape change forcing edits in the transport or UI layer; one middleware that authenticates and logs and parses.

### O - Open/Closed
- **Means:** units are open to extension, closed to modification.
- **Rule:** add behavior by ADDING code (a new module, a new registry entry, a new strategy, a new variant value), not by editing working code. Replace a growing `if/else`, `switch` or `match` chain on a type, kind or status with a typed registry (a map of strategies) whose entries all implement one shared abstraction. A new variant is then one new module plus one registry entry, and the caller does not change. Registry keys are typed constants or enums, never string literals. Extend cross-cutting behavior by composition (middleware, wrappers, decorators), not by editing every caller.
- **Red flags:** every new option edits the same switch; a shared unit gains a boolean flag per caller; "just add another case"; selection by a switch on raw string literals.

### L - Liskov Substitution
- **Means:** anything that stands in for an abstraction (an implementation, a subtype, an adapter, a fake or mock) is usable wherever the abstraction is expected, with no caller changes and no surprises.
- **Rule:** a substitute accepts the same or more and returns the same or more, never less. It must not throw where the contract does not, return an empty value where a value is promised, ignore inputs the original honors, narrow the accepted values, add hidden preconditions, or change side effects (a "read" that writes). If a subtype must disable an inherited capability, the hierarchy is wrong: use composition or a separate type. The real implementation and its fake pass the same contract tests, error shape included.
- **Red flags:** runtime type or vendor-name checks in the consumer to special-case one implementation; an override that throws "not implemented" or "not supported"; a fake that behaves differently from the real thing.

### I - Interface Segregation
- **Means:** a consumer depends only on what it uses.
- **Rule:** no fat abstractions forced on callers. Split a large abstraction into small role types (a reader and a writer instead of one repository with every method) and let each consumer require only its role, so a unit that only reads cannot delete, and its test fake implements only what it calls. Use focused input and output shapes (a create input, a public output) instead of one entity type reused for input, storage and output. Pass the specific fields or functions a unit needs, not the whole object or module.
- **Red flags:** implementations with empty or throwing methods only to satisfy a type; tests that must stub many methods or build a huge object to exercise one behavior; a dependency with methods this consumer never calls; a consumer coupled to a large module for one value.

### D - Dependency Inversion
- **Means:** high-level logic (business rules, services, UI logic) depends on abstractions it owns, not on concrete low-level details.
- **Rule:** high-level code never imports or calls a concrete vendor SDK, DB driver, ORM client, message broker client, mail library, HTTP client aimed at a vendor API, the filesystem, or environment variables. Instead:
  1. Declare what it needs as an abstraction in the project's own terms (a type, protocol, interface or function signature).
  2. Implement it in one adapter per vendor or infrastructure piece. The adapter is the only file that imports the vendor package, and data access is the only layer that touches the ORM or driver.
  3. The consumer receives the implementation through parameters (factory or constructor arguments, function arguments, props, context). It never constructs or imports a concrete dependency itself.
  4. Choose and construct concrete implementations in ONE composition root (the app bootstrap, or a factory it calls), reading config there from the config module and passing it in.
- **Not vendor boundaries:** framework basics and UI component libraries are used directly, not wrapped. Each project's `CORE_RULES.md` lists its exemptions.
- **Direction:** transport or UI -> services -> data access and adapters. Lower layers never import from higher ones.
- **Payoff:** swapping a vendor means writing one adapter; a unit is tested with a fake passed in, without patching modules or globals.
- **Red flags:** a vendor, driver, broker or mail package imported in a service, handler, controller or component; a DB client constructed outside its single owner; a raw HTTP call to a vendor API outside its adapter; env vars read inside logic; a test that must patch a module or global to run.

### Applying SOLID without over-engineering
- Use the principles to remove real pain (duplication, tangled changes, untestable code), not to add layers.
- Add an abstraction, extension point or registry only for one of three reasons: a real second implementation (apply O when the SECOND variant arrives, then refactor), a vendor boundary (wrap a vendor package from its first use, per D), or a test seam (a dependency that must be replaced by a fake to test the unit). Otherwise write the direct code.
- When principles conflict, prefer S and D first (they protect testability), and keep the simplest design that satisfies all five.
- In review and in your own self-check, name the principle when you flag or fix something ("splitting this service, S"), so the reason is on record.

## DRY (base rules, every code project)

Project `CORE_RULES.md` files extend this section the same way as the SOLID section above.

These rules are binding. Before writing new code (a function, hook, component, constant, type, schema, config value or doc paragraph), search the codebase for one that already does the job and reuse or extend it. Writing a second copy of something that exists is a bug to fix now.

- **Means:** every piece of knowledge has one source of truth. Knowledge is not only logic: it is also a constant or magic value, a type, a validation rule, a config value, a message text, a mapping between two systems, and a fact stated in docs. When it changes, it changes in exactly one place.
- **Rule:** a fact, rule or value that already has a home is imported, called or linked from that home, never retyped. Code that repeats a business rule or a contract is merged into one unit on its second copy. Code that only repeats mechanics (a few similar lines with no shared meaning) is merged on its third copy (rule of three), once the common shape is clear.
- **How:**
  1. **Search first.** Before writing a helper, component, hook, constant or type, search by name and by behavior (the literal value, the key call, the error text). If something close exists, extend it within its own responsibility instead of writing a near twin.
  2. **Put shared code at the closest common place.** Code shared inside one feature stays in that feature's folder; code shared across features moves to the nearest shared folder for its layer. Never a global `utils` or `helpers` dump with unrelated functions: name the module after what it holds.
  3. **Define once, import everywhere.** Constants and enums, config values, types, validation schemas, error codes, route paths, cache keys and user-facing texts each live in one module and are imported. Config is read once through the config module (see SOLID, D).
  4. **Derive instead of restating.** Types come from the schema that validates the data, not a hand-written twin. A list, map or union that follows from another one is computed from it, not maintained by hand next to it. Docs link to the file or section that holds a fact instead of copying it.
  5. **One schema per boundary.** When two sides of a boundary validate the same data and can share code, they use one shared schema. When they cannot (separate repos or languages), one written contract is the source of truth and each side keeps exactly one schema that follows it.
  6. **Fix at the source.** When a bug fix must be applied in several places, first merge those places into one, then fix it once.
- **Limit:** DRY removes repeated knowledge, not repeated-looking text. Two pieces of code that look alike but change for different reasons stay separate; merging them couples unrelated changes. A wrong abstraction costs more than duplication: when a shared unit needs a flag, mode or optional parameter per caller to serve them all, split it back. Tests may repeat setup for readability. The limits in "Applying SOLID without over-engineering" above apply here too.
- **Red flags:** copy-pasted blocks that differ in a name or a value; the same literal or magic value (a number, string, URL, key or duration) in two or more files; parallel `switch` or `if` chains on the same type or status in different places (merge them into one map, per SOLID, O); the same validation written twice where one shared schema is possible; a type that restates a schema field by field; a doc that copies a fact from another doc or from code; a shared unit gaining a boolean parameter per caller; a fix or rename that must be repeated in several places.
- **In review:** name the duplicated knowledge and its single home when you flag or fix it ("status labels now come from one map, DRY").

## Error handling and fail fast (base rules, every code project)

These rules are binding. The concrete error factory, error classes and handler location are stack-specific: the project's `CORE_RULES.md` names them, or names the error-handling file under its `workflow/` when it has one.

- **Means:** a failure surfaces where it happens, with a clear type, and is handled once. The program never carries on in a state it does not understand.
- **Rule:** never swallow an error: no empty catch, no catch that only logs and then continues, and no returning `null`, `undefined`, `None`, an empty value or a default to hide a failure. Validate input at the boundary where it enters (request, message, job payload, file, env, third-party response) and reject it there, before any work starts. Each error is handled in exactly one place: lower layers throw or raise, and the boundary's error handler (error middleware, the top-level handler of a job, consumer or CLI) turns it into a response, a log entry or a retry. Throw typed or domain errors, never bare strings or generic errors whose message must be parsed. The user sees a safe message and a stable error code, never a stack trace, SQL, file path, vendor message or internal detail.
- **How:**
  1. Catch only where you can do something meaningful: retry, fall back to a documented default, add context and re-throw, or translate a vendor error into a domain error inside its adapter (SOLID, D). Otherwise let it propagate to the error handler.
  2. When re-throwing, keep the original error as the cause.
  3. Create errors through the project's error factory or error classes; check the existing ones before adding a new type.
  4. Log an error once, where it is handled, with context (request id, operation, the ids involved) and without secrets or personal data.
  5. An expected outcome that is not a failure (a search with no match, an empty list) is a normal return value. An absence that breaks the caller's contract is an error.
- **Red flags:** an empty catch block or a bare `except: pass`; a catch that logs and then runs the normal flow; a function that returns `null` both on failure and on "not found"; try/catch in every controller or handler instead of one error handler; throwing a plain string or a generic error with only a message; branching on an error's message text; an error response that passes on a vendor or database message; the same error logged at several layers; input validated deep inside a service after it crossed the boundary unchecked.

## KISS and YAGNI (base rules, every code project)

- **Means:** KISS (keep it simple): the simplest solution that meets today's requirement. YAGNI (you aren't gonna need it): no code for a need that does not exist yet.
- **Rule:** build what the current task needs and nothing else. No config option, flag, parameter, extension point, generic type or layer that no caller uses today. No speculative features, "just in case" branches or handling for scenarios that cannot happen. Prefer the standard library, the framework's built-in way and existing project code over a new dependency or a hand-rolled mechanism. Unused code is deleted, never commented out; version control keeps the history. When an abstraction is justified, the limits in "Applying SOLID without over-engineering" above decide it.
- **How:**
  1. Before writing, state the requirement in one sentence. Code that does not serve it is out.
  2. Pick the plainest construct that works: a function before a class, a map before a plugin system, a direct call before an event.
  3. When you notice a future need, write it down (a TODO entry or an issue) instead of coding it.
  4. After the change works, reread it and remove what is not needed: unused parameters, dead branches, wrappers that only forward a call.
  5. Measure before optimizing: no cache, pool or batch without a measured problem.
- **Red flags:** a parameter or option that every caller passes with the same value, or never passes; a "generic" or "flexible" helper with one caller; commented-out code; a flag for behavior nobody asked to toggle; a clever one-liner that needs a comment to explain it; a new dependency for a few lines of code.

## Early return and nesting (base rules, every code project)

- **Means:** the main path of a function reads top to bottom at the lowest indentation; special cases leave early.
- **Rule:** handle invalid input, missing data, permission failures and other edge cases first, with guard clauses that return, throw or skip, then write the main path without extra indentation. No `else` after a branch that returns or throws. Inside a function body, at most two levels of nested blocks (for example a condition inside a loop); a third level is extracted into a named function or flattened with a guard.
- **How:** invert the condition and exit early instead of wrapping the whole body in a positive condition; in a loop, skip items with `continue` instead of wrapping the loop body; replace a ladder of conditions on one value with a map (SOLID, O); when a combined condition is hard to read, give it a named boolean or a predicate function.
- **Red flags:** code that drifts further right with each block (the "arrow" shape); `else` after `return`; the main logic in the innermost block; a pile of closing braces or dedents at the end of a function; having to track several open conditions to know which state applies on a line.

## One level of abstraction per function (base rules, every code project)

SOLID, S says a function works at one level of abstraction; this section says how to spot a mix and fix it.

- **Means:** every line in a function body sits at the same level of detail, so the function reads as a short list of steps named in the problem's language.
- **Rule:** do not mix a business decision with the low-level detail that carries it out (a query string, string or date formatting, index arithmetic, HTTP headers and status plumbing, retry loops, parsing) in the same body. Extract the detail into a named function, so the caller reads as steps.
- **How:**
  1. Read the function aloud. If you switch between "what" (decide, approve, notify) and "how" (build the string, walk the bytes), extract the "how".
  2. Name an extracted function after its intent ("is eligible for a reminder"), not its mechanics ("check dates and flags").
  3. Keep the top-level function to a few calls and the decisions between them. A block that needs a comment to say what it does is a candidate for a named function.
  4. Do not extract a one-line expression that is already clear: the goal is one level, not the most functions.
- **Red flags:** a business rule next to a raw query, a regex or manual string building; comment headers inside a function that separate its "parts"; a function that both decides and formats its output; index math inside a function about domain decisions.

## Command-query separation (base rules, every code project)

- **Means:** a function either answers a question (a query: returns data, changes nothing) or does something (a command: changes state), not both.
- **Rule:** a query (get, find, list, count, is, has, can, compute) has no side effect a caller can observe: no write, no send, no mutation of its inputs or of shared state. A command (create, update, delete, send, save, set, enqueue) makes its change and returns no data, except in these allowed cases, used knowingly and named so the change is obvious:
  1. A create that returns the new id or the created record.
  2. An operation that must read and change in one atomic step: pop from a stack or queue, compare-and-set, increment-and-get, claim the next job.
  3. A result or status the caller must check (succeeded, already existed, rejected).
- **How:** split a "get or create" into a query and a command unless it must be atomic; then name it after both ("get or create"). A cache or memoization that callers cannot observe is not a side effect, and neither are logging and metrics.
- **Red flags:** a getter that saves, sends or sets a flag; a "check" or "validate" function that also fixes the data; a function that returns a value and also mutates its argument; a query that gives a different answer when called twice in a row with the same input and no change in between.

## Immutability and pure functions (base rules, every code project)

- **Means:** data is not changed after it is created unless changing it is the explicit job of the code that owns it, and as much logic as possible is pure: the same input always gives the same output, with no side effects.
- **Rule:** never mutate a function's arguments or shared state (module-level variables, singletons, objects owned by another unit). Return a new value instead (a copy with the change, a new collection). Keep side effects (I/O, database, network, clock, randomness, global state) at the edges, in the units whose job they are (SOLID, D), and keep the decision logic between them pure. A value that does not change is declared with the language's constant, final, frozen or readonly form.
- **How:**
  1. Compute in pure functions that take values and return values; call them from a thin shell that reads input, calls the pure core and writes the result.
  2. Pass time, randomness and generated ids in as parameters (or through an injected provider), so the core stays pure and testable.
  3. Copy before changing data you do not own; use the language's non-mutating operations on collections.
  4. Mutating a local value the function created itself (building a list in a loop) is fine while it does not escape until done.
  5. Mutable module-level state is allowed only for an owned, documented cache or registry that exactly one unit changes.
- **Red flags:** a function that sorts, appends to, deletes from or reassigns fields of an argument; a module-level mutable variable changed from several places; a pure-looking helper that reads the clock, env or a global; tests that pass alone and fail together (shared state); a default argument or shared constant that gets mutated.

## Law of Demeter (base rules, every code project, low priority)

- **Means:** a unit talks only to its direct collaborators (its own fields, its parameters, objects it creates) and not to the internals of objects it reaches through them.
- **Rule:** avoid reach-through chains such as `a.b.c.d()` that walk into another object's structure to act on it. Ask the direct collaborator to do the work, or have the caller pass in the specific value the unit needs (SOLID, I). Low priority: apply it when a chain couples a unit to another unit's internal structure, and do not refactor working code only for this rule.
- **Not violations:** fluent builders and query builders that return the same kind of object on each call; chained operations on collections or streams; reading fields of plain data (DTOs, records, parsed config, API responses) whose shape is a published contract.
- **How:** add a method on the collaborator that says what you want done ("tell, don't ask"), or pass the inner value in directly.
- **Red flags:** a chain of three or more hops through different objects' internals; a change to one unit's inner structure breaking callers several layers away; tests that must build deeply nested fakes to reach one value.
