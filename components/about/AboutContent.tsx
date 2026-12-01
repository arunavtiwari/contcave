import AboutCTA from "@/components/about/AboutCTA";
import AboutStory from "@/components/about/AboutStory";
import AboutValues from "@/components/about/AboutValues";
import AboutVision from "@/components/about/AboutVision";

const AboutContent = () => (
    <div className="space-y-24 py-16 md:space-y-32 md:py-24">
        <AboutStory />
        <AboutValues />
        <div className="-mx-6 bg-muted/50 px-6 py-16 md:rounded-3xl">
            <AboutVision />
        </div>
        <AboutCTA />
    </div>
);

export default AboutContent;
