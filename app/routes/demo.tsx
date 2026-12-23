import { Navigate } from "react-router";

// The demo page itself is components/demo.tsx: root.tsx shows it to anyone signed out.
export function meta() {
  return [
    { title: "Try the Healix demo" },
    { name: "description", content: "Look around a school clinic system with made-up students. No account needed." },
  ];
}

/** Already signed in, so there is nothing to start. */
export default function Demo() {
  return <Navigate to="/" replace />;
}
