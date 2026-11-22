# realtime

Socket.IO on the same HTTP server (`socket.ts`). Customer tracking: `order:join` `{ code }` (the ack carries the current `OrderPublic`), room `order:<code>`, server event `order:updated`. Clients must re-join and refetch on every reconnect (weak network in Gaza, PRD §7); see the API README. TODO: `staff:cashier` / `staff:kitchen` rooms behind staff auth.
