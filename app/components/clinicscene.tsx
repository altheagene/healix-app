/** Healix's own picture: a school clinic room, drawn in the app's palette. Used on the landing
 * and sign-in pages; `bed` shows only the bed, to fill a tall space. Decoration, so it is hidden
 * from screen readers. */
export default function ClinicScene({ className = "", bed = false }: { className?: string; bed?: boolean }) {
    return (
        <svg viewBox={bed ? "712 0 424 560" : "0 0 1200 560"} aria-hidden="true" className={className} preserveAspectRatio={bed ? "xMidYMax slice" : "xMidYMid meet"}>
            {/* Room */}
            <rect width="1200" height="560" fill="#dcf3e0" />
            <rect y="318" width="1200" height="132" fill="#bce7c3" />
            <rect y="314" width="1200" height="8" fill="#fff" />
            <rect y="446" width="1200" height="114" fill="#eaf6a8" />
            <rect y="440" width="1200" height="10" fill="#fff" />
            <path d="M330 95 L560 446 H190 L90 285 Z" fill="#fff" opacity=".28" />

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

            {/* Curtain round the bed */}
            <rect x="800" y="48" width="400" height="9" rx="4" fill="#0b3d3a" />
            <path d="M1092 56h108v384q-14 10-27 0t-27 0-27 0-27 0Z" fill="#fff" />
            <path d="M1119 58v382M1146 58v382M1173 58v382" stroke="#d7e3de" strokeWidth="4" />

            {/* Bed, and a student resting */}
            <ellipse cx="926" cy="502" rx="216" ry="13" fill="#c6d87a" />
            <path d="M742 300v198M1112 340v158" stroke="#0b3d3a" strokeWidth="14" strokeLinecap="round" />
            <path d="M742 316h-1M735 420h384" stroke="#0b3d3a" strokeWidth="16" strokeLinecap="round" />
            <rect x="748" y="372" width="362" height="46" rx="14" fill="#fff" />
            <path d="M756 372q-4-42 32-42h54q24 0 24 42Z" fill="#cfeaf7" />
            <circle cx="822" cy="334" r="33" fill="#d99c74" />
            <path d="M790 341q-8-44 32-45 36 1 33 30-20 2-32-12-8 18-33 27Z" fill="#33231d" />
            <path d="M828 342q5 4 10 0M843 338q3 3 7 0" stroke="#33231d" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M834 354q5 3 10 1" stroke="#33231d" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M852 400q-8-52 40-58 84-10 134 12 58-14 84 26v26q-6 14-22 14H872q-16 0-20-20Z" fill="#5bb56a" />
            <path d="M852 400q-8-52 40-58 13-2 27-3-38 26-30 81h-17q-16 0-20-20Z" fill="#eaf6a8" />
            <path d="M960 372q40-8 70 6M1000 398q38-10 70-2" stroke="#449454" strokeWidth="5" fill="none" strokeLinecap="round" />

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

            {/* Plant */}
            <path d="M618 442q-44-46-26-104 28 44 28 100 2-76 38-112 14 62-32 116 26-40 58-40-12 38-54 46-40 2-60-36 32 0 48 30Z" fill="#449454" />
            <path d="M582 440h76l-10 68h-56Z" fill="#fff" /><path d="M579 434h82v16h-82z" fill="#e4ebe6" />
        </svg>
    )
}
