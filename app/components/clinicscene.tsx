/** Healix's own pictures: a school clinic, drawn in the app's palette. The landing page shows the
 * whole room, the sign-in page the nurse's desk. Decoration, so hidden from screen readers. */
export default function ClinicScene({ className = "" }: { className?: string }) {
    return (
        <svg viewBox="0 0 1200 560" aria-hidden="true" className={className}>
            <Room />
            {/* Window: the school field */}
            <rect x="72" y="58" width="256" height="222" rx="14" fill="#fff" />
            <svg x="86" y="72" width="228" height="194" viewBox="0 0 228 194">
                <rect width="228" height="194" rx="6" fill="#cfeaf7" />
                <circle cx="176" cy="46" r="21" fill="#ffd66b" />
                <path d="M22 52a13 13 0 0 1 25-5 11 11 0 0 1 17 9 9 9 0 0 1-4 17H26a11 11 0 0 1-4-21Z" fill="#fff" />
                <path d="M0 128Q60 92 122 122T228 108V194H0Z" fill="#7dcf8a" />
                <path d="M0 156Q80 128 228 152V194H0Z" fill="#5bb56a" />
                <path d="M122 88h62v46h-62z" fill="#fff" /><path d="M114 90l39-24 39 24Z" fill="#e98b6d" />
                <path d="M146 112h14v22h-14z" fill="#0b3d3a" />
                <path d="M129 98h10v10h-10zM167 98h10v10h-10z" fill="#9fc6b0" />
                <path d="M153 66V44" stroke="#0b3d3a" strokeWidth="2" /><path d="M153 45h15l-4 5 4 5h-15Z" fill="#e98b6d" />
            </svg>
            <path d="M200 72V266M86 170H314" stroke="#fff" strokeWidth="8" />
            <rect x="60" y="276" width="280" height="14" rx="7" fill="#fff" />

            {/* Clock */}
            <circle cx="404" cy="112" r="37" fill="#0b3d3a" /><circle cx="404" cy="112" r="29" fill="#fff" />
            <path d="M404 112V92M404 112l15 8" stroke="#0b3d3a" strokeWidth="4" strokeLinecap="round" />

            {/* Medicine cabinet */}
            <rect x="484" y="82" width="180" height="200" rx="14" fill="#0b3d3a" opacity=".12" />
            <rect x="476" y="74" width="180" height="200" rx="14" fill="#fff" />
            <rect x="490" y="88" width="152" height="172" rx="8" fill="#e3efe7" />
            <path d="M490 170H642M490 252H642" stroke="#9fc6b0" strokeWidth="6" />
            <g>
                <rect x="502" y="126" width="24" height="41" rx="5" fill="#e98b6d" /><rect x="505" y="116" width="18" height="12" rx="3" fill="#fff" /><rect x="502" y="140" width="24" height="13" fill="#fff" />
                <rect x="534" y="134" width="36" height="33" rx="4" fill="#5bb56a" /><path d="M552 141v18M543 150h18" stroke="#fff" strokeWidth="5" />
                <rect x="578" y="120" width="20" height="47" rx="6" fill="#d8ef7a" /><rect x="580" y="111" width="16" height="11" rx="3" fill="#0b3d3a" />
                <rect x="605" y="130" width="26" height="37" rx="5" fill="#8cc9e8" /><rect x="609" y="121" width="18" height="11" rx="3" fill="#fff" />
                <rect x="502" y="214" width="46" height="35" rx="4" fill="#fff" /><path d="M525 221v20M515 231h20" stroke="#e98b6d" strokeWidth="6" />
                <rect x="556" y="204" width="22" height="45" rx="6" fill="#286b5a" /><rect x="559" y="195" width="16" height="11" rx="3" fill="#d8ef7a" />
                <circle cx="608" cy="232" r="17" fill="#fff" /><circle cx="608" cy="232" r="7" fill="#e3efe7" />
            </g>

            {/* Height chart */}
            <rect x="706" y="70" width="46" height="244" rx="6" fill="#fff" />
            <path d="M706 100h20M706 128h12M706 156h20M706 184h12M706 212h20M706 240h12M706 268h20" stroke="#43846f" strokeWidth="3" />

            {/* Desk with Healix open */}
            <ellipse cx="300" cy="512" rx="236" ry="12" fill="#c6d87a" />
            <path d="M108 384v124M492 384v124" stroke="#175548" strokeWidth="16" strokeLinecap="round" />
            <rect x="374" y="386" width="112" height="84" rx="6" fill="#286b5a" /><path d="M416 412h28M416 446h28" stroke="#d8ef7a" strokeWidth="6" strokeLinecap="round" /><path d="M374 428h112" stroke="#175548" strokeWidth="4" />
            <rect x="80" y="368" width="440" height="22" rx="9" fill="#0b3d3a" />
            <path d="M262 340h40v26h-40z" fill="#9aaea8" /><rect x="232" y="360" width="100" height="9" rx="4" fill="#7b8c87" />
            <rect x="188" y="214" width="190" height="130" rx="12" fill="#082e2c" /><rect x="198" y="224" width="170" height="110" rx="5" fill="#fff" />
            <rect x="198" y="224" width="26" height="110" fill="#0b3d3a" /><circle cx="211" cy="238" r="6" fill="#d8ef7a" />
            <rect x="234" y="234" width="62" height="9" rx="4" fill="#0b3d3a" />
            <rect x="234" y="252" width="58" height="24" rx="5" fill="#eaf6a8" /><rect x="299" y="252" width="58" height="24" rx="5" fill="#bce7c3" />
            <path d="M234 290h122M234 304h96M234 318h110" stroke="#d7e3de" strokeWidth="6" strokeLinecap="round" />
            <path d="M416 368l9-26h46l9 26Z" fill="#e98b6d" /><circle cx="448" cy="356" r="8" fill="#fff" />
            <path d="M408 344v-8q0-10 10-10h60q10 0 10 10v8q0 3-3 3h-14q-3 0-3-3v-5h-40v5q0 3-3 3h-14q-3 0-3-3Z" fill="#0b3d3a" />
            <path d="M122 332h34v36h-34z" fill="#fff" /><path d="M122 340q-14 0-13 11t13 9" fill="none" stroke="#fff" strokeWidth="6" />
            {/* Chair */}
            <path d="M282 516v-46M250 520h64" stroke="#0b3d3a" strokeWidth="9" strokeLinecap="round" /><rect x="236" y="444" width="92" height="28" rx="13" fill="#e98b6d" />

            {/* Notice board */}
            <rect x="822" y="76" width="296" height="168" rx="12" fill="#fff" />
            <rect x="834" y="88" width="272" height="144" rx="6" fill="#f3d9b1" />
            <path d="M852 108h66v84h-66z" fill="#fff" /><path d="M863 146h44M863 160h44M863 174h28" stroke="#9fc6b0" strokeWidth="5" strokeLinecap="round" /><path d="M863 124h30" stroke="#0b3d3a" strokeWidth="7" strokeLinecap="round" />
            <path d="M936 104h72v96h-72z" fill="#cfeaf7" /><path d="M972 122q26 34 0 54-26-20 0-54Z" fill="#fff" /><path d="M952 188h40" stroke="#0b3d3a" strokeWidth="6" strokeLinecap="round" />
            <path d="M1026 112h62v62h-62z" fill="#d8ef7a" /><path d="M1057 160q-24-17-17-30 9-9 17 2 8-11 17-2 7 13-17 30Z" fill="#0b3d3a" />
            <path d="M1030 188h54v30h-54z" fill="#fff" /><path d="M1039 203h36" stroke="#9fc6b0" strokeWidth="5" strokeLinecap="round" />
            <g fill="#e98b6d"><circle cx="885" cy="108" r="5" /><circle cx="972" cy="104" r="5" /><circle cx="1057" cy="112" r="5" /><circle cx="1057" cy="188" r="5" /></g>

            {/* Bench by the door, with a student's things on it */}
            <ellipse cx="962" cy="508" rx="206" ry="12" fill="#c6d87a" />
            <path d="M812 412v92M1112 412v92" stroke="#175548" strokeWidth="15" strokeLinecap="round" /><path d="M812 462h300" stroke="#175548" strokeWidth="9" />
            <rect x="774" y="394" width="376" height="24" rx="11" fill="#0b3d3a" />
            <rect x="838" y="376" width="104" height="18" rx="4" fill="#fff" /><path d="M838 380h12v10h-12z" fill="#8cc9e8" />
            <rect x="848" y="359" width="88" height="17" rx="4" fill="#5bb56a" /><path d="M860 367h30" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
            <rect x="968" y="340" width="26" height="54" rx="8" fill="#8cc9e8" /><rect x="972" y="328" width="18" height="14" rx="4" fill="#0b3d3a" /><path d="M968 360h26v14h-26z" fill="#fff" />
            <Backpack x={1026} y={268} />

            {/* Plant */}
            <path d="M618 442q-44-46-26-104 28 44 28 100 2-76 38-112 14 62-32 116 26-40 58-40-12 38-54 46-40 2-60-36 32 0 48 30Z" fill="#449454" />
            <path d="M582 440h76l-10 68h-56Z" fill="#fff" /><path d="M579 434h82v16h-82z" fill="#e4ebe6" />
        </svg>
    )
}

/** The nurse's desk by the window, for a tall panel. The wall goes on past the picture on every
 * side, so the panel can be any shape, and the top is left clear for a heading. */
export function DeskScene({ className = "" }: { className?: string }) {
    return (
        <svg viewBox="70 -190 590 750" aria-hidden="true" preserveAspectRatio="xMidYMax meet" className={className}>
            <Room />
            {/* Window: the school field */}
            <rect x="72" y="58" width="256" height="222" rx="14" fill="#fff" />
            <svg x="86" y="72" width="228" height="194" viewBox="0 0 228 194">
                <rect width="228" height="194" rx="6" fill="#cfeaf7" />
                <circle cx="176" cy="46" r="21" fill="#ffd66b" />
                <path d="M22 52a13 13 0 0 1 25-5 11 11 0 0 1 17 9 9 9 0 0 1-4 17H26a11 11 0 0 1-4-21Z" fill="#fff" />
                <path d="M0 128Q60 92 122 122T228 108V194H0Z" fill="#7dcf8a" />
                <path d="M0 156Q80 128 228 152V194H0Z" fill="#5bb56a" />
                <path d="M122 88h62v46h-62z" fill="#fff" /><path d="M114 90l39-24 39 24Z" fill="#e98b6d" />
                <path d="M146 112h14v22h-14z" fill="#0b3d3a" />
                <path d="M129 98h10v10h-10zM167 98h10v10h-10z" fill="#9fc6b0" />
                <path d="M153 66V44" stroke="#0b3d3a" strokeWidth="2" /><path d="M153 45h15l-4 5 4 5h-15Z" fill="#e98b6d" />
            </svg>
            <path d="M200 72V266M86 170H314" stroke="#fff" strokeWidth="8" />
            <rect x="60" y="276" width="280" height="14" rx="7" fill="#fff" />

            {/* Clock */}
            <circle cx="436" cy="112" r="37" fill="#0b3d3a" /><circle cx="436" cy="112" r="29" fill="#fff" />
            <path d="M436 112V92M436 112l15 8" stroke="#0b3d3a" strokeWidth="4" strokeLinecap="round" />

            {/* Desk with Healix open */}
            <ellipse cx="300" cy="512" rx="236" ry="12" fill="#c6d87a" />
            <path d="M108 384v124M492 384v124" stroke="#175548" strokeWidth="16" strokeLinecap="round" />
            <rect x="374" y="386" width="112" height="84" rx="6" fill="#286b5a" /><path d="M416 412h28M416 446h28" stroke="#d8ef7a" strokeWidth="6" strokeLinecap="round" /><path d="M374 428h112" stroke="#175548" strokeWidth="4" />
            <rect x="80" y="368" width="440" height="22" rx="9" fill="#0b3d3a" />
            <path d="M262 340h40v26h-40z" fill="#9aaea8" /><rect x="232" y="360" width="100" height="9" rx="4" fill="#7b8c87" />
            <rect x="188" y="214" width="190" height="130" rx="12" fill="#082e2c" /><rect x="198" y="224" width="170" height="110" rx="5" fill="#fff" />
            <rect x="198" y="224" width="26" height="110" fill="#0b3d3a" /><circle cx="211" cy="238" r="6" fill="#d8ef7a" />
            <rect x="234" y="234" width="62" height="9" rx="4" fill="#0b3d3a" />
            <rect x="234" y="252" width="58" height="24" rx="5" fill="#eaf6a8" /><rect x="299" y="252" width="58" height="24" rx="5" fill="#bce7c3" />
            <path d="M234 290h122M234 304h96M234 318h110" stroke="#d7e3de" strokeWidth="6" strokeLinecap="round" />
            <path d="M416 368l9-26h46l9 26Z" fill="#e98b6d" /><circle cx="448" cy="356" r="8" fill="#fff" />
            <path d="M408 344v-8q0-10 10-10h60q10 0 10 10v8q0 3-3 3h-14q-3 0-3-3v-5h-40v5q0 3-3 3h-14q-3 0-3-3Z" fill="#0b3d3a" />
            <path d="M122 332h34v36h-34z" fill="#fff" /><path d="M122 340q-14 0-13 11t13 9" fill="none" stroke="#fff" strokeWidth="6" />
            {/* Chair */}
            <path d="M282 516v-46M250 520h64" stroke="#0b3d3a" strokeWidth="9" strokeLinecap="round" /><rect x="236" y="444" width="92" height="28" rx="13" fill="#e98b6d" />

            <Backpack x={540} y={386} />
        </svg>
    )
}

/** Wall and floor, wider than any picture that uses them. */
function Room() {
    return (<>
        <rect x="-1500" y="-1500" width="4200" height="1960" fill="#dcf3e0" />
        <rect x="-1500" y="318" width="4200" height="132" fill="#bce7c3" />
        <rect x="-1500" y="314" width="4200" height="8" fill="#fff" />
        <rect x="-1500" y="446" width="4200" height="114" fill="#eaf6a8" />
        <rect x="-1500" y="440" width="4200" height="10" fill="#fff" />
        {/* Light from the window */}
        <path d="M330 95 L560 446 H190 L90 285 Z" fill="#fff" opacity=".28" />
    </>)
}

function Backpack({ x, y }: { x: number; y: number }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <path d="M36 14q0-16 16-16t16 16" fill="none" stroke="#0b3d3a" strokeWidth="7" />
            <path d="M8 56q-14 4-12 30t14 34" fill="none" stroke="#b85f43" strokeWidth="9" strokeLinecap="round" />
            <path d="M6 50Q6 10 52 10T98 50v62q0 14-14 14H20q-14 0-14-14Z" fill="#e98b6d" />
            <path d="M22 44q6-16 30-16t30 16" fill="none" stroke="#b85f43" strokeWidth="4" strokeLinecap="round" />
            <rect x="18" y="66" width="68" height="46" rx="11" fill="#d97757" /><path d="M28 80h48" stroke="#b85f43" strokeWidth="4" strokeLinecap="round" />
            <path d="M70 80v13" stroke="#0b3d3a" strokeWidth="3" /><circle cx="70" cy="98" r="7" fill="#d8ef7a" />
        </g>
    )
}
