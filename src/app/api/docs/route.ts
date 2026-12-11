import { NextRequest, NextResponse } from "next/server";
import { getApiDocs } from "@/lib/swagger";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    const user = await getAuthenticatedUser(request);
    if (!user || !isAdmin(user.role)) {
        return NextResponse.json(
            { status: false, message: "Acesso restrito ao administrador.", error: "Forbidden" },
            { status: user ? 403 : 401 }
        );
    }

    const spec = getApiDocs();
    return NextResponse.json(spec);
}
