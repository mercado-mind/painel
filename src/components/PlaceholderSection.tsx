import { Card, CardContent } from "@/components/ui/card";
import { LucideIcon } from "lucide-react";

interface PlaceholderSectionProps {
  title: string;
  description: string;
  icon: LucideIcon;
}

export const PlaceholderSection = ({ title, description, icon: Icon }: PlaceholderSectionProps) => {
  return (
    <div className="space-y-6 animate-fade-in">
      <Card className="overflow-hidden border-2 border-dashed">
        <CardContent className="py-16 text-center">
          <div className="flex flex-col items-center gap-4">
            <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center">
              <Icon className="h-8 w-8 text-primary" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-semibold">{title}</h3>
              <p className="text-muted-foreground max-w-md mx-auto">{description}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
